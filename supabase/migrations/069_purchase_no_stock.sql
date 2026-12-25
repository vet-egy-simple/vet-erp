-- 069: «فاتورة قديمة – من غير إضافة للمخزون» في فاتورة الشراء (طلب المستخدم 25/12).
-- فاتورة سابقة للجرد: قيمتها والمدفوع منها بيتحسبوا على المورد عادي، لكن الكميات مبتعملش حركة مخزون
-- ومبتغيّرش سعر الجملة، والأصناف بتتكتب لوحدها في الملحوظات. الإلغاء (cancel_purchase) بيعكس حركات
-- الفاتورة الموجودة بس، فمش محتاج تغيير: الفاتورة دي ملهاش حركات.
alter table public.purchases add column if not exists no_stock boolean not null default false;

-- ملحوظة المستخدم + قايمة الأصناف. القايمة القديمة بتتشال وتتكتب من جديد، فبتفضل مطابقة للسطور بعد أي تعديل.
create or replace function public.purchase_stockless_notes(p_id bigint, p_notes text) returns text
 language sql stable security definer set search_path to 'public'
as $$
  select concat_ws(E'\n',
    nullif(trim(both E' \n\r' from regexp_replace(coalesce(p_notes, ''), E'\\r?\\n?فاتورة قديمة \\(الكميات متضافتش للمخزون\\):(\\r?\\n• [^\\n]*)*', '', 'g')), ''),
    'فاتورة قديمة (الكميات متضافتش للمخزون):',
    (select string_agg('• ' || pr.name || ': ' || trim_scale(l.qty) || ' × ' || trim_scale(l.cost) || ' = ' || trim_scale(round(l.qty * l.cost, 2)), E'\n' order by l.id)
       from purchase_lines l join products pr on pr.id = l.product_id where l.purchase_id = p_id and not l.removed))
$$;
revoke all on function public.purchase_stockless_notes(bigint, text) from public, anon, authenticated;

-- نفس post_purchase بتاعة 066 + no_stock
create or replace function public.post_purchase(p jsonb)
 returns bigint
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare pid bigint; ln jsonb; pr record; ex date; wid int; paid numeric; ns boolean := coalesce((p->>'no_stock')::boolean, false);
begin
  perform public.require_role('accountant','manager');
  if jsonb_array_length(coalesce(p->'lines','[]')) = 0 then raise exception 'الفاتورة فاضية'; end if;
  paid := coalesce((p->>'paid')::numeric, 0);
  if paid < 0 then raise exception 'المدفوع مينفعش يبقى بالسالب'; end if;
  wid := coalesce((p->>'warehouse_id')::int, 1);
  insert into purchases(supplier_id, warehouse_id, supplier_invoice_no, purchase_date, notes, discount, no_stock)
  values ((p->>'supplier_id')::int, wid, p->>'supplier_invoice_no',
          coalesce((p->>'purchase_date')::date, cairo_today()), p->>'notes', coalesce((p->>'discount')::numeric, 0), ns)
  returning id into pid;
  for ln in select * from jsonb_array_elements(p->'lines') loop
    select * into pr from products where id = (ln->>'product_id')::int;
    if not found then raise exception 'صنف مش موجود'; end if;
    ex := case when coalesce(ln->>'expiry','') = '' then null
               else to_date(left(ln->>'expiry', 7) || '-01', 'YYYY-MM-DD') end;
    insert into purchase_lines(purchase_id, product_id, qty, cost, expiry, batch)
    values (pid, pr.id, (ln->>'qty')::numeric, (ln->>'cost')::numeric, ex, nullif(ln->>'batch',''));
    -- فاتورة قديمة قبل الجرد: السطر بيتحسب على المورد بس، من غير مخزون ولا سعر جملة
    if ns then continue; end if;
    insert into stock_moves(product_id, warehouse_id, qty, ref_type, ref_id, expiry, batch, move_date)
    values (pr.id, wid, (ln->>'qty')::numeric, 'purchase', pid, ex, nullif(ln->>'batch',''),
            coalesce((p->>'purchase_date')::date, cairo_today()));
    if pr.kind = 'طيور' then
      -- الكتاكيت والطيور: سعر الشراء بيتحدث على طول (المدير بيحط أسعار بيعها الصبح)
      update products set wholesale_price = (ln->>'cost')::numeric where id = pr.id;
    elsif (ln->>'cost')::numeric <> pr.wholesale_price then
      update price_requests set new_price = (ln->>'cost')::numeric, purchase_id = pid, requested_at = now()
       where product_id = pr.id and status = 'pending';
      if not found then
        insert into price_requests(product_id, purchase_id, old_price, new_price)
        values (pr.id, pid, pr.wholesale_price, (ln->>'cost')::numeric);
      end if;
    end if;
  end loop;
  if ns then update purchases set notes = purchase_stockless_notes(pid, notes) where id = pid; end if;
  if paid > 0 then
    insert into supplier_payments(supplier_id, amount, method, purchase_id, account_id, pay_date, notes)
    values ((p->>'supplier_id')::int, paid, coalesce(nullif(p->>'pay_method',''), 'cash'), pid, nullif(p->>'pay_account','')::int,
            coalesce((p->>'purchase_date')::date, cairo_today()), 'دفع مع فاتورة شراء ' || coalesce(p->>'supplier_invoice_no', pid::text));
  end if;
  return pid;
end $function$;

-- نفس edit_purchase بتاعة 067، والفاتورة القديمة تعديلها ميلمسش المخزون ولا الأسعار
create or replace function public.edit_purchase(p_id bigint, p jsonb) returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare pu purchases; ln jsonb; l purchase_lines; pr record; o jsonb; n jsonb; ot numeric; nt numeric; q numeric; c numeric; rsn text := trim(coalesce(p->>'reason', ''));
  ns bigint := nullif(p->>'supplier_id', '')::bigint; ns_name text;
  op numeric; oacc int; np numeric; nacc int; pay_changed boolean := false;
  is_new boolean; n_add int := 0; n_rem int := 0; rid bigint;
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
    into o, ot from purchase_lines where purchase_id = p_id and not removed;

  for ln in select * from jsonb_array_elements(coalesce(p->'lines', '[]')) loop
    q := (ln->>'qty')::numeric; c := (ln->>'cost')::numeric;
    if q is null or q <= 0 or c is null or c < 0 then raise exception 'راجع الكمية والسعر'; end if;
    is_new := nullif(ln->>'id', '') is null;
    if is_new then
      if pu.is_return then raise exception 'مينفعش تضيف أصناف على مرتجع'; end if;
      select * into pr from products where id = (ln->>'product_id')::int;
      if not found then raise exception 'صنف مش موجود'; end if;
      insert into purchase_lines(purchase_id, product_id, qty, cost) values (p_id, pr.id, q, c) returning * into l;
      if not pu.no_stock then
        insert into stock_moves(product_id, warehouse_id, qty, ref_type, ref_id, move_date, note)
        values (pr.id, pu.warehouse_id, q, 'purchase', p_id, pu.purchase_date, 'تعديل فاتورة شراء (صنف مضاف): ' || rsn);
      end if;
      n_add := n_add + 1;
    else
      select * into l from purchase_lines where id = (ln->>'id')::bigint and purchase_id = p_id for update;
      if l.id is null then raise exception 'سطر مش في الفاتورة دي'; end if;
      if l.removed and not coalesce((ln->>'restore')::boolean, false) then
        raise exception 'في صنف اتحذف من الفاتورة دي من شاشة تانية، اقفل الفاتورة وافتحها تاني'; end if;
      if q <> l.qty and not pu.no_stock then
        insert into stock_moves(product_id, warehouse_id, qty, ref_type, ref_id, expiry, batch, move_date, note)
        values (l.product_id, pu.warehouse_id, q - l.qty, 'purchase', p_id, l.expiry, l.batch, pu.purchase_date, 'تعديل فاتورة شراء: ' || rsn);
      end if;
      update purchase_lines set qty = q, cost = c, removed = false where id = l.id;
      select * into pr from products where id = l.product_id;
    end if;
    if (is_new or c <> l.cost) and not pu.no_stock then
      if pr.kind = 'طيور' then
        -- صنف مضاف على فاتورة قديمة ميغيّرش سعر النهارده لو في شراء أحدث منه
        if not is_new or not exists (select 1 from purchase_lines x join purchases y on y.id = x.purchase_id
             where x.product_id = pr.id and not x.removed and y.status = 'posted' and not y.is_return and y.id <> p_id and (y.purchase_date, y.id) > (pu.purchase_date, p_id)) then
          update products set wholesale_price = c where id = pr.id;
        end if;
      elsif c <> pr.wholesale_price then
        update price_requests set new_price = c, purchase_id = p_id, requested_at = now() where product_id = pr.id and status = 'pending';
        if not found then insert into price_requests(product_id, purchase_id, old_price, new_price) values (pr.id, p_id, pr.wholesale_price, c); end if;
      end if;
    end if;
  end loop;

  for rid in select distinct value::bigint from jsonb_array_elements_text(coalesce(p->'remove', '[]')) loop
    select * into l from purchase_lines where id = rid and purchase_id = p_id for update;
    if l.id is null then raise exception 'سطر مش في الفاتورة دي'; end if;
    if l.removed then continue; end if;
    -- المرتجع متسجل باسم الفاتورة الأصلية (زي cancel_purchase)
    if exists (select 1 from purchases r join purchase_lines rl on rl.purchase_id = r.id
        where r.is_return and r.status = 'posted' and r.supplier_id = pu.supplier_id and rl.product_id = l.product_id and not rl.removed
          and r.supplier_invoice_no = 'مرتجع ' || coalesce(nullif(pu.supplier_invoice_no, ''), '#' || p_id)) then
      raise exception 'الصنف «%» عليه مرتجع للمورد من الفاتورة دي، الغي المرتجع الأول', (select name from products where id = l.product_id); end if;
    if not pu.no_stock then
      insert into stock_moves(product_id, warehouse_id, qty, ref_type, ref_id, expiry, batch, move_date, note)
      values (l.product_id, pu.warehouse_id, -l.qty, 'purchase', p_id, l.expiry, l.batch, pu.purchase_date, 'تعديل فاتورة شراء (صنف محذوف): ' || rsn);
    end if;
    update purchase_lines set qty = 0, removed = true where id = l.id;
    -- طلب تغيير سعر الجملة المستني من الصنف ده ملوش لازمة، إلا لو الصنف لسه في سطر تاني
    update price_requests set status = 'rejected', decided_by = auth.uid(), decided_at = now()
     where purchase_id = p_id and product_id = l.product_id and status = 'pending'
       and not exists (select 1 from purchase_lines x where x.purchase_id = p_id and x.product_id = l.product_id and not x.removed);
    n_rem := n_rem + 1;
  end loop;
  if not exists (select 1 from purchase_lines where purchase_id = p_id and not removed) then
    raise exception 'الفاتورة مينفعش تبقى فاضية، لو عاوز تلغيها استخدم «تراجع»'; end if;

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
  if pu.no_stock then update purchases set notes = purchase_stockless_notes(p_id, notes) where id = p_id; end if;
  if p ? 'discount' then update purchases set discount = coalesce((p->>'discount')::numeric, 0) where id = p_id; end if;
  if ns is not null then update purchases set supplier_id = ns where id = p_id; end if;
  select jsonb_agg(jsonb_build_object('id', id, 'product_id', product_id, 'qty', qty, 'cost', cost) order by id), sum(qty * cost) - coalesce((select discount from purchases where id = p_id), 0)
    into n, nt from purchase_lines where purchase_id = p_id and not removed;
  insert into invoice_edits(kind, doc_id, reason, old_data, new_data, old_total, new_total)
  values ('purchase', p_id, rsn,
    jsonb_build_object('lines', o, 'discount', pu.discount, 'notes', pu.notes, 'supplier_id', pu.supplier_id, 'supplier', (select name from suppliers where id = pu.supplier_id), 'paid', op, 'pay_account', oacc),
    jsonb_build_object('lines', n, 'discount', (select discount from purchases where id = p_id), 'notes', (select notes from purchases where id = p_id), 'supplier_id', coalesce(ns, pu.supplier_id),
      'supplier', coalesce(ns_name, (select name from suppliers where id = pu.supplier_id)), 'paid', np, 'pay_account', nacc), ot, nt);
  return jsonb_build_object('old_total', ot, 'new_total', nt, 'supplier_changed', ns is not null, 'supplier', ns_name, 'paid_changed', pay_changed, 'old_paid', op, 'paid', np, 'added', n_add, 'removed', n_rem);
end $function$;

-- فاتورة اتحفظت عادي وطلعت قديمة: بتتشال من المخزون بحركة عكسية، وقيمتها والمدفوع منها يفضلوا على المورد.
-- (سعر جملة الطيور اللي اتغيّر وقت الحفظ مبيرجعش، زي الإلغاء)
create or replace function public.set_purchase_no_stock(p_id bigint, p_reason text) returns void
 language plpgsql security definer set search_path to 'public'
as $$
declare pu purchases; rsn text := trim(coalesce(p_reason, '')); t numeric;
begin
  perform require_role('manager','accountant');
  if rsn = '' then raise exception 'لازم تكتب السبب'; end if;
  select * into pu from purchases where id = p_id for update;
  if pu.id is null or pu.status <> 'posted' or pu.is_return then raise exception 'فاتورة الشراء دي مش موجودة أو اتلغت'; end if;
  if pu.no_stock then raise exception 'الفاتورة دي أصلًا مش داخلة المخزون'; end if;
  if is_month_closed(pu.purchase_date) then raise exception 'الشهر ده مقفول'; end if;
  insert into stock_moves(product_id, warehouse_id, qty, ref_type, ref_id, expiry, batch, move_date, note)
  select product_id, warehouse_id, -sum(qty), ref_type, ref_id, expiry, batch, move_date, 'فاتورة قديمة من غير مخزون: ' || rsn
    from stock_moves where ref_id = p_id and ref_type = 'purchase'
   group by product_id, warehouse_id, ref_type, ref_id, expiry, batch, move_date having sum(qty) <> 0;
  update price_requests set status = 'rejected', decided_by = auth.uid(), decided_at = now() where purchase_id = p_id and status = 'pending';
  update purchases set no_stock = true, notes = purchase_stockless_notes(p_id, notes) where id = p_id;
  select coalesce(sum(qty * cost), 0) - coalesce(pu.discount, 0) into t from purchase_lines where purchase_id = p_id and not removed;
  insert into invoice_edits(kind, doc_id, reason, old_data, new_data, old_total, new_total)
  values ('purchase', p_id, 'اتشالت من المخزون: ' || rsn, jsonb_build_object('no_stock', false, 'notes', pu.notes),
    jsonb_build_object('no_stock', true, 'notes', (select notes from purchases where id = p_id)), t, t);
end $$;
revoke all on function public.set_purchase_no_stock(bigint, text) from public, anon;
grant execute on function public.set_purchase_no_stock(bigint, text) to authenticated;

-- «تقفيل اليوم»: عمود الشراء ميحسبش كميات الفاتورة القديمة (نفس 053 غير كده)
create or replace function public.day_summary(d date)
returns table(product_id int, grp text, carry numeric, bought numeric, sold numeric, ret numeric, dead numeric, left_qty numeric, short numeric)
language sql stable security definer set search_path to 'public' as $$
  with pr as (select id, sheet_group from products where (kind = 'طيور' or on_sheet) and active is not false),
  c as (select product_id, qty, left_qty from day_carry where biz_date = d),
  b as (select l.product_id, sum(case when p.is_return then -l.qty else l.qty end) q from purchases p join purchase_lines l on l.purchase_id = p.id
        where p.purchase_date = d and p.status <> 'cancelled' and not p.no_stock group by 1),
  s as (select l.product_id, sum(l.qty) q from invoices i join invoice_lines l on l.invoice_id = i.id and l.active
        where i.biz_date = d and i.status <> 'cancelled' group by 1),
  m as (select product_id, sum(case when kind = 'return' then qty else 0 end) r, sum(case when kind = 'dead' then qty else 0 end) dd
        from driver_moves where biz_date = d and status = 'posted' group by 1)
  select pr.id, pr.sheet_group, coalesce(c.qty, 0), coalesce(b.q, 0), coalesce(s.q, 0), coalesce(m.r, 0), coalesce(m.dd, 0), coalesce(c.left_qty, 0),
    coalesce(c.qty, 0) + coalesce(b.q, 0) - coalesce(s.q, 0) - coalesce(m.r, 0) - coalesce(m.dd, 0) - coalesce(c.left_qty, 0)
  from pr left join c on c.product_id = pr.id left join b on b.product_id = pr.id left join s on s.product_id = pr.id left join m on m.product_id = pr.id
  where has_role('manager','accountant','reviewer');
$$;
