-- 048: «ملحوظات» فاتورة الشراء: purchases.notes موجود من الأول وpost_purchase بيحفظه.
-- هنا بس edit_purchase بيقبل notes (اختياري) ويسجل القديم/الجديد في invoice_edits. مفيش تغيير في الجداول.
create or replace function public.edit_purchase(p_id bigint, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pu purchases; ln jsonb; l purchase_lines; pr record; o jsonb; n jsonb; ot numeric; nt numeric; q numeric; c numeric; rsn text := trim(coalesce(p->>'reason', ''));
  ns bigint := nullif(p->>'supplier_id', '')::bigint; ns_name text;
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
  if p ? 'notes' then update purchases set notes = nullif(trim(p->>'notes'), '') where id = p_id; end if;
  if p ? 'discount' then update purchases set discount = coalesce((p->>'discount')::numeric, 0) where id = p_id; end if;
  if ns is not null then update purchases set supplier_id = ns where id = p_id; end if;
  select jsonb_agg(jsonb_build_object('id', id, 'product_id', product_id, 'qty', qty, 'cost', cost) order by id), sum(qty * cost) - coalesce((select discount from purchases where id = p_id), 0)
    into n, nt from purchase_lines where purchase_id = p_id;
  insert into invoice_edits(kind, doc_id, reason, old_data, new_data, old_total, new_total)
  values ('purchase', p_id, rsn,
    jsonb_build_object('lines', o, 'discount', pu.discount, 'notes', pu.notes, 'supplier_id', pu.supplier_id, 'supplier', (select name from suppliers where id = pu.supplier_id)),
    jsonb_build_object('lines', n, 'discount', (select discount from purchases where id = p_id), 'notes', (select notes from purchases where id = p_id), 'supplier_id', coalesce(ns, pu.supplier_id),
      'supplier', coalesce(ns_name, (select name from suppliers where id = pu.supplier_id))), ot, nt);
  return jsonb_build_object('old_total', ot, 'new_total', nt, 'supplier_changed', ns is not null, 'supplier', ns_name);
end $$;
grant execute on function public.edit_purchase(bigint, jsonb) to authenticated;
