-- 049: تعديل «المدفوع» من نافذة تعديل فاتورة الشراء (مع اختيار الحساب).
-- edit_purchase بيقبل paid + pay_account (اختياري). لو اتغير المبلغ أو الحساب: سدادات الفاتورة القديمة بتتلغي بسبب التعديل
-- وبيتسجل سداد واحد جديد، فرصيد المورد والخزنة بيتحسبوا مرة واحدة. القديم/الجديد بيتسجل في invoice_edits. مفيش تغيير في الجداول.
create or replace function public.edit_purchase(p_id bigint, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pu purchases; ln jsonb; l purchase_lines; pr record; o jsonb; n jsonb; ot numeric; nt numeric; q numeric; c numeric; rsn text := trim(coalesce(p->>'reason', ''));
  ns bigint := nullif(p->>'supplier_id', '')::bigint; ns_name text;
  op numeric; oacc int; np numeric; nacc int; pay_changed boolean := false;
begin
  perform require_role('manager','accountant');
  if rsn = '' then raise exception 'اكتب سبب التعديل'; end if;
  select * into pu from purchases where id = p_id for update;
  if pu.id is null or pu.status <> 'posted' then raise exception 'فاتورة الشراء دي مش موجودة أو اتلغت'; end if;
  if is_month_closed(pu.purchase_date) then raise exception 'الشهر ده مقفول، مينفعش تعدّل فواتيره'; end if;
  if ns is not null and ns <> pu.supplier_id then
    select name into ns_name from suppliers where id = ns;
    if ns_name is null then raise exception 'المورد ده مش موجود'; end if;
    if exists (select 1 from supplier_payments where purchase_id = p_id and status = 'posted') then
      raise exception 'في سداد مربوط بالفاتورة دي، عدّل السداد الأول قبل تغيير المورد'; end if;
  else ns := null; end if;
  select jsonb_agg(jsonb_build_object('id', id, 'product_id', product_id, 'qty', qty, 'cost', cost) order by id), sum(qty * cost) - coalesce(pu.discount, 0)
    into o, ot from purchase_lines where purchase_id = p_id;
  for ln in select * from jsonb_array_elements(coalesce(p->'lines', '[]')) loop
    select * into l from purchase_lines where id = (ln->>'id')::bigint and purchase_id = p_id for update;
    if l.id is null then raise exception 'سطر مش في الفاتورة دي'; end if;
    q := (ln->>'qty')::numeric; c := (ln->>'cost')::numeric;
    if q is null or q <= 0 or c is null or c < 0 then raise exception 'راجع الكمية والسعر'; end if;
    if q <> l.qty then
      insert into stock_moves(product_id, warehouse_id, qty, ref_type, ref_id, move_date, note)
      values (l.product_id, pu.warehouse_id, q - l.qty, 'purchase', p_id, cairo_today(), 'تعديل فاتورة شراء: ' || rsn);
    end if;
    update purchase_lines set qty = q, cost = c where id = l.id;
    if c <> l.cost then
      select * into pr from products where id = l.product_id;
      if pr.kind = 'طيور' then update products set wholesale_price = c where id = pr.id;
      elsif c <> pr.wholesale_price then
        update price_requests set new_price = c, purchase_id = p_id, requested_at = now() where product_id = pr.id and status = 'pending';
        if not found then insert into price_requests(product_id, purchase_id, old_price, new_price) values (pr.id, p_id, pr.wholesale_price, c); end if;
      end if;
    end if;
  end loop;
  -- 049: المدفوع مع الفاتورة. القديم بيتلغي (بيفضل في السجل) ولو في مبلغ جديد بيتسجل سداد واحد بالحساب المختار، فمفيش ازدواج.
  select coalesce(sum(amount), 0), min(account_id) into op, oacc from supplier_payments where purchase_id = p_id and status = 'posted' and party_xfer_id is null;
  np := op; nacc := oacc;
  if p ? 'paid' then
    np := coalesce(nullif(p->>'paid', '')::numeric, 0); nacc := nullif(p->>'pay_account', '')::int;
    if np < 0 then raise exception 'المدفوع مينفعش يبقى بالسالب'; end if;
    if np > 0 and not exists (select 1 from accounts where id = nacc and active) then raise exception 'اختار الحساب اللي اتدفع منه'; end if;
    if np = 0 then nacc := null; end if;
    if np <> op or (np > 0 and nacc is distinct from oacc) then
      pay_changed := true;
      update supplier_payments set status = 'cancelled', cancel_reason = 'تعديل فاتورة شراء: ' || rsn
       where purchase_id = p_id and status = 'posted' and party_xfer_id is null;
      if np > 0 then
        insert into supplier_payments(supplier_id, amount, method, purchase_id, account_id, pay_date, notes)
        values (coalesce(ns, pu.supplier_id), np, 'cash', p_id, nacc, pu.purchase_date, 'دفع مع فاتورة شراء ' || coalesce(nullif(pu.supplier_invoice_no, ''), p_id::text) || ' (معدّل)');
      end if;
    end if;
  end if;
  if p ? 'notes' then update purchases set notes = nullif(trim(p->>'notes'), '') where id = p_id; end if;
  if p ? 'discount' then update purchases set discount = coalesce((p->>'discount')::numeric, 0) where id = p_id; end if;
  if ns is not null then update purchases set supplier_id = ns where id = p_id; end if;
  select jsonb_agg(jsonb_build_object('id', id, 'product_id', product_id, 'qty', qty, 'cost', cost) order by id), sum(qty * cost) - coalesce((select discount from purchases where id = p_id), 0)
    into n, nt from purchase_lines where purchase_id = p_id;
  insert into invoice_edits(kind, doc_id, reason, old_data, new_data, old_total, new_total)
  values ('purchase', p_id, rsn,
    jsonb_build_object('lines', o, 'discount', pu.discount, 'notes', pu.notes, 'supplier_id', pu.supplier_id, 'supplier', (select name from suppliers where id = pu.supplier_id), 'paid', op, 'pay_account', oacc),
    jsonb_build_object('lines', n, 'discount', (select discount from purchases where id = p_id), 'notes', (select notes from purchases where id = p_id), 'supplier_id', coalesce(ns, pu.supplier_id),
      'supplier', coalesce(ns_name, (select name from suppliers where id = pu.supplier_id)), 'paid', np, 'pay_account', nacc), ot, nt);
  return jsonb_build_object('old_total', ot, 'new_total', nt, 'supplier_changed', ns is not null, 'supplier', ns_name, 'paid_changed', pay_changed, 'old_paid', op, 'paid', np);
end $$;
grant execute on function public.edit_purchase(bigint, jsonb) to authenticated;
