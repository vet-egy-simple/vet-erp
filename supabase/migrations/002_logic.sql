-- =====================================================================
-- Vet ERP - المرحلة الأولى: الحسابات (views) والعمليات (RPC) والصلاحيات
-- كل عملية بتغيّر مخزون أو مديونية بتتم من خلال function واحدة
-- عشان تتم كلها أو متتمش خالص.
-- =====================================================================

-- ---------- Views ----------
create view public.v_invoice_totals with (security_invoker = true) as
select i.id,
       coalesce(sum(l.qty * l.price) filter (where l.active), 0) as subtotal,
       coalesce(sum(l.qty * l.price) filter (where l.active), 0) - i.discount as total,
       coalesce(sum(l.qty * coalesce(l.cost,0)) filter (where l.active), 0) as cost_total
from public.invoices i left join public.invoice_lines l on l.invoice_id = i.id
group by i.id;

-- الرصيد الفعلي + المحجوز في فواتير مستنية + المتاح
create view public.v_stock with (security_invoker = true) as
select p.id as product_id, w.id as warehouse_id, p.name, p.company, p.kind, p.sale_price, p.min_qty,
       coalesce(m.on_hand, 0) as on_hand,
       coalesce(r.reserved, 0) as reserved,
       coalesce(m.on_hand, 0) - coalesce(r.reserved, 0) as available,
       m.last_out
from public.products p
cross join public.warehouses w
left join (select product_id, warehouse_id, sum(qty) as on_hand,
                  max(move_date) filter (where qty < 0) as last_out
           from public.stock_moves group by 1,2) m on m.product_id = p.id and m.warehouse_id = w.id
left join (select l.product_id, i.warehouse_id, sum(l.qty) as reserved
           from public.invoice_lines l join public.invoices i on i.id = l.invoice_id
           where i.status = 'pending' and l.active group by 1,2) r on r.product_id = p.id and r.warehouse_id = w.id
where p.active and w.active;

create view public.v_customer_balance with (security_invoker = true) as
select c.id as customer_id, c.name,
       c.opening_balance
       + coalesce((select sum(t.total) from public.invoices i join public.v_invoice_totals t on t.id = i.id
                   where i.customer_id = c.id and i.status = 'approved'), 0)
       - coalesce((select sum(amount) from public.customer_payments p
                   where p.customer_id = c.id and p.status = 'posted'), 0) as balance
from public.customers c
where public.has_role('manager','accountant');

create view public.v_supplier_balance with (security_invoker = true) as
select s.id as supplier_id, s.name,
       s.opening_balance
       + coalesce((select sum(l.qty * l.cost) from public.purchases pu join public.purchase_lines l on l.purchase_id = pu.id
                   where pu.supplier_id = s.id and pu.status = 'posted'), 0)
       - coalesce((select sum(amount) from public.supplier_payments p
                   where p.supplier_id = s.id and p.status = 'posted'), 0) as balance
from public.suppliers s
where public.has_role('manager','accountant');

-- ---------- منع تعديل سعر الجملة إلا من المدير أو من خلال اعتماد ----------
create or replace function public.guard_wholesale() returns trigger
language plpgsql as $$
begin
  if new.wholesale_price is distinct from old.wholesale_price
     and current_user in ('authenticated','anon')
     and not public.has_role('manager') then
    raise exception 'تعديل سعر الجملة محتاج موافقة المدير';
  end if;
  return new;
end $$;
create trigger products_guard_wholesale before update on public.products
for each row execute function public.guard_wholesale();

-- ---------- مساعد: التأكد من الدور ----------
create or replace function public.require_role(variadic roles text[]) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role(variadic roles) then
    raise exception 'مش مسموح لك بالعملية دي';
  end if;
end $$;

-- ---------- أمين المخزن: فاتورة جديدة (مستنية المحاسب) ----------
-- p = {customer_id | customer:{name,phone,address,rep_id}, rep_id, discount, notes,
--      lines:[{product_id, qty}]}
create or replace function public.create_warehouse_invoice(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare cid int; iid bigint; ln jsonb; pr record;
begin
  perform public.require_role('warehouse','accountant','manager');
  if jsonb_array_length(coalesce(p->'lines','[]')) = 0 then raise exception 'الفاتورة فاضية'; end if;
  cid := (p->>'customer_id')::int;
  if cid is null then
    if coalesce(trim(p#>>'{customer,name}'),'') = '' then raise exception 'اختار العميل أو اكتب اسمه'; end if;
    insert into customers(name, phone, address, rep_id)
    values (trim(p#>>'{customer,name}'), nullif(trim(p#>>'{customer,phone}'),''),
            nullif(trim(p#>>'{customer,address}'),''), (p#>>'{customer,rep_id}')::int)
    returning id into cid;
  end if;
  insert into invoices(customer_id, rep_id, discount, notes, source, status)
  values (cid, coalesce((p->>'rep_id')::int, (select rep_id from customers where id = cid)),
          coalesce((p->>'discount')::numeric, 0), p->>'notes', 'warehouse', 'pending')
  returning id into iid;
  for ln in select * from jsonb_array_elements(p->'lines') loop
    select * into pr from products where id = (ln->>'product_id')::int and active;
    if not found then raise exception 'صنف مش موجود'; end if;
    insert into invoice_lines(invoice_id, product_id, qty, price)
    values (iid, pr.id, (ln->>'qty')::numeric, pr.sale_price);
  end loop;
  return iid;
end $$;

-- ---------- مسؤول الحجوزات: تحديد السواق ----------
create or replace function public.set_driver(p_kind text, p_id bigint, p_driver int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_role('bookings','accountant','manager');
  if p_kind = 'invoice' then
    update invoices set driver_id = p_driver where id = p_id and status = 'pending';
  else
    update bookings set driver_id = p_driver where id = p_id and status = 'open';
  end if;
  if not found then raise exception 'مينفعش تغيّر السواق بعد الاعتماد'; end if;
end $$;

-- ---------- مسؤول الحجوزات: حجز جديد ----------
-- p = {customer_id | customer:{name,phone}, booking_date, driver_id, notes, lines:[{product_id, qty}]}
create or replace function public.create_booking(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare cid int; bid bigint; ln jsonb;
begin
  perform public.require_role('bookings','accountant','manager');
  cid := (p->>'customer_id')::int;
  if cid is null then
    if coalesce(trim(p#>>'{customer,name}'),'') = '' then raise exception 'اختار العميل'; end if;
    insert into customers(name, phone) values (trim(p#>>'{customer,name}'), nullif(trim(p#>>'{customer,phone}'),''))
    returning id into cid;
  end if;
  insert into bookings(customer_id, booking_date, driver_id, notes)
  values (cid, coalesce((p->>'booking_date')::date, cairo_today() + 1), (p->>'driver_id')::int, p->>'notes')
  returning id into bid;
  for ln in select * from jsonb_array_elements(coalesce(p->'lines','[]')) loop
    insert into booking_lines(booking_id, product_id, qty) values (bid, (ln->>'product_id')::int, (ln->>'qty')::numeric);
  end loop;
  return bid;
end $$;

-- ---------- المحاسب: حفظ واعتماد فاتورة ----------
-- p = {id (فاتورة مستنية بيعتمدها) | null (فاتورة جديدة),
--      customer_id, driver_id, rep_id, discount, notes, approver_name,
--      lines:[{product_id, qty, price}],
--      merge_ids:[فواتير مخزن اتسحبت جوه الفاتورة], booking_ids:[...]}
create or replace function public.approve_invoice(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare iid bigint; ino bigint; ln jsonb; mid bigint; pr record; st text;
begin
  perform public.require_role('accountant','manager');
  if jsonb_array_length(coalesce(p->'lines','[]')) = 0 then raise exception 'الفاتورة فاضية'; end if;
  if coalesce(trim(p->>'approver_name'),'') = '' then raise exception 'اختار اسم المحاسب الشغال'; end if;
  iid := (p->>'id')::bigint;

  if iid is not null then
    select status into st from invoices where id = iid for update;
    if st is distinct from 'pending' then raise exception 'الفاتورة دي مش مستنية اعتماد'; end if;
    update invoice_lines set active = false where invoice_id = iid and active;
    update invoices set customer_id = (p->>'customer_id')::int,
                        driver_id = (p->>'driver_id')::int,
                        rep_id = coalesce((p->>'rep_id')::int, rep_id),
                        discount = coalesce((p->>'discount')::numeric, 0),
                        notes = p->>'notes'
     where id = iid;
  else
    insert into invoices(customer_id, driver_id, rep_id, discount, notes, source, status)
    values ((p->>'customer_id')::int, (p->>'driver_id')::int,
            coalesce((p->>'rep_id')::int, (select rep_id from customers where id = (p->>'customer_id')::int)),
            coalesce((p->>'discount')::numeric, 0), p->>'notes', 'accountant', 'pending')
    returning id into iid;
  end if;

  -- الفواتير اللي اتسحبت جوه الفاتورة دي
  for mid in select (x)::bigint from jsonb_array_elements_text(coalesce(p->'merge_ids','[]')) x loop
    if mid = iid then continue; end if;
    update invoices set status = 'merged', merged_into = iid
     where id = mid and status = 'pending';
    if not found then raise exception 'فاتورة المخزن رقم % مش متاحة للسحب', mid; end if;
  end loop;

  for ln in select * from jsonb_array_elements(p->'lines') loop
    select * into pr from products where id = (ln->>'product_id')::int;
    if not found then raise exception 'صنف مش موجود'; end if;
    insert into invoice_lines(invoice_id, product_id, qty, price, cost)
    values (iid, pr.id, (ln->>'qty')::numeric, (ln->>'price')::numeric, pr.wholesale_price);
    insert into stock_moves(product_id, warehouse_id, qty, ref_type, ref_id, move_date)
    values (pr.id, (select warehouse_id from invoices where id = iid), -(ln->>'qty')::numeric, 'sale', iid, cairo_today());
  end loop;

  ino := nextval('invoice_no_seq');
  update invoices set status = 'approved', invoice_no = ino, biz_date = cairo_today(),
                      approved_by = auth.uid(), approved_at = now(), approver_name = trim(p->>'approver_name')
   where id = iid;

  update bookings set status = 'invoiced', invoice_id = iid
   where id in (select (x)::bigint from jsonb_array_elements_text(coalesce(p->'booking_ids','[]')) x)
     and status = 'open';

  return jsonb_build_object('id', iid, 'invoice_no', ino);
end $$;

-- ---------- إلغاء فاتورة (بسبب، مفيش مسح) ----------
create or replace function public.cancel_invoice(p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare st text;
begin
  perform public.require_role('accountant','manager');
  if coalesce(trim(p_reason),'') = '' then raise exception 'لازم تكتب سبب الإلغاء'; end if;
  select status into st from invoices where id = p_id for update;
  if st not in ('pending','approved') then raise exception 'الفاتورة مش قابلة للإلغاء'; end if;
  if st = 'approved' then
    insert into stock_moves(product_id, warehouse_id, qty, ref_type, ref_id, note)
    select l.product_id, i.warehouse_id, l.qty, 'cancel', i.id, 'إلغاء فاتورة'
      from invoice_lines l join invoices i on i.id = l.invoice_id
     where i.id = p_id and l.active;
  end if;
  update invoices set status = 'cancelled', cancel_reason = trim(p_reason), delivered_ack_at = null, delivered_ack_by = null
   where id = p_id;
end $$;

-- ---------- المحاسب: فاتورة شراء ----------
-- p = {supplier_id, warehouse_id, supplier_invoice_no, purchase_date, notes,
--      lines:[{product_id, qty, cost, expiry:'YYYY-MM', batch}]}
create or replace function public.post_purchase(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare pid bigint; ln jsonb; pr record; ex date; wid int;
begin
  perform public.require_role('accountant','manager');
  if jsonb_array_length(coalesce(p->'lines','[]')) = 0 then raise exception 'الفاتورة فاضية'; end if;
  wid := coalesce((p->>'warehouse_id')::int, 1);
  insert into purchases(supplier_id, warehouse_id, supplier_invoice_no, purchase_date, notes)
  values ((p->>'supplier_id')::int, wid, p->>'supplier_invoice_no',
          coalesce((p->>'purchase_date')::date, cairo_today()), p->>'notes')
  returning id into pid;
  for ln in select * from jsonb_array_elements(p->'lines') loop
    select * into pr from products where id = (ln->>'product_id')::int;
    if not found then raise exception 'صنف مش موجود'; end if;
    ex := case when coalesce(ln->>'expiry','') = '' then null
               else to_date(left(ln->>'expiry', 7) || '-01', 'YYYY-MM-DD') end;
    if pr.kind = 'دواء' and ex is null then
      raise exception 'لازم تكتب شهر وسنة الصلاحية للصنف: %', pr.name;
    end if;
    insert into purchase_lines(purchase_id, product_id, qty, cost, expiry, batch)
    values (pid, pr.id, (ln->>'qty')::numeric, (ln->>'cost')::numeric, ex, nullif(ln->>'batch',''));
    insert into stock_moves(product_id, warehouse_id, qty, ref_type, ref_id, expiry, batch, move_date)
    values (pr.id, wid, (ln->>'qty')::numeric, 'purchase', pid, ex, nullif(ln->>'batch',''),
            coalesce((p->>'purchase_date')::date, cairo_today()));
    -- سعر جملة مختلف = طلب للمدير
    if (ln->>'cost')::numeric <> pr.wholesale_price then
      update price_requests set new_price = (ln->>'cost')::numeric, purchase_id = pid, requested_at = now()
       where product_id = pr.id and status = 'pending';
      if not found then
        insert into price_requests(product_id, purchase_id, old_price, new_price)
        values (pr.id, pid, pr.wholesale_price, (ln->>'cost')::numeric);
      end if;
    end if;
  end loop;
  return pid;
end $$;

-- ---------- أمين المخزن: «أقر أنا ... استلمت» ----------
create or replace function public.receive_purchase(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_role('warehouse','manager');
  update purchases set received_by = auth.uid(), received_at = now(),
         received_name = (select full_name from profiles where id = auth.uid())
   where id = p_id and received_at is null and status = 'posted';
  if not found then raise exception 'الفاتورة دي اتستلمت قبل كده'; end if;
end $$;

-- ---------- أمين المخزن: استلام تعديل/إلغاء عمله المحاسب ----------
create or replace function public.ack_invoice(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_role('warehouse','manager');
  update invoices set delivered_ack_by = auth.uid(), delivered_ack_at = now()
   where id = p_id and delivered_ack_at is null;
end $$;

-- ---------- المدير: اعتماد / تعديل / رفض سعر الجملة ----------
create or replace function public.decide_price(p_id bigint, p_approve boolean, p_price numeric default null) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  perform public.require_role('manager');
  select * into r from price_requests where id = p_id and status = 'pending' for update;
  if not found then raise exception 'الطلب ده اتحسم قبل كده'; end if;
  if p_approve then
    update products set wholesale_price = coalesce(p_price, r.new_price) where id = r.product_id;
  end if;
  update price_requests set status = case when p_approve then 'approved' else 'rejected' end,
         final_price = case when p_approve then coalesce(p_price, r.new_price) end,
         decided_by = auth.uid(), decided_at = now()
   where id = p_id;
end $$;

-- ---------- إلغاء تحصيل / سداد ----------
create or replace function public.cancel_payment(p_table text, p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_role('accountant','manager');
  if coalesce(trim(p_reason),'') = '' then raise exception 'لازم تكتب السبب'; end if;
  if p_table = 'customer' then
    update customer_payments set status = 'cancelled', cancel_reason = p_reason where id = p_id and status = 'posted';
  else
    update supplier_payments set status = 'cancelled', cancel_reason = p_reason where id = p_id and status = 'posted';
  end if;
end $$;

-- =====================================================================
-- الصلاحيات (RLS)
-- =====================================================================
do $$
declare t text;
begin
  foreach t in array array['profiles','warehouses','people','vehicles','products','customers','suppliers',
    'bookings','booking_lines','invoices','invoice_lines','purchases','purchase_lines','price_requests',
    'stock_moves','customer_payments','supplier_payments','audit_log']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;
revoke all on all functions in schema public from anon, public;
grant execute on all functions in schema public to authenticated;
grant usage on all sequences in schema public to authenticated;
grant select, insert, update on all tables in schema public to authenticated;
grant select on public.v_stock, public.v_invoice_totals, public.v_customer_balance, public.v_supplier_balance to authenticated;

-- اليوزرات
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.has_role('manager','accountant'));
create policy profiles_mgr on public.profiles for update to authenticated
  using (public.has_role('manager')) with check (public.has_role('manager'));

-- بيانات أساسية: الكل يقرا
create policy r_wh   on public.warehouses for select to authenticated using (public.my_role() is not null);
create policy r_ppl  on public.people     for select to authenticated using (public.my_role() is not null);
create policy r_veh  on public.vehicles   for select to authenticated using (public.my_role() is not null);
create policy r_prod on public.products   for select to authenticated using (public.my_role() is not null);
create policy r_cust on public.customers  for select to authenticated using (public.my_role() is not null);
create policy r_supp on public.suppliers  for select to authenticated using (public.has_role('manager','accountant','warehouse'));

-- المدير بيضيف ويعدل الأشخاص والعربيات والمخازن
create policy w_wh_i  on public.warehouses for insert to authenticated with check (public.has_role('manager'));
create policy w_wh_u  on public.warehouses for update to authenticated using (public.has_role('manager'));
create policy w_ppl_i on public.people for insert to authenticated with check (public.has_role('manager'));
create policy w_ppl_u on public.people for update to authenticated using (public.has_role('manager'));
create policy w_veh_i on public.vehicles for insert to authenticated with check (public.has_role('manager'));
create policy w_veh_u on public.vehicles for update to authenticated using (public.has_role('manager'));
-- الأصناف والعملاء والموردين: المدير والمحاسب (سعر الجملة محمي بالـ trigger)
create policy w_prod_i on public.products for insert to authenticated with check (public.has_role('manager','accountant'));
create policy w_prod_u on public.products for update to authenticated using (public.has_role('manager','accountant'));
create policy w_cust_i on public.customers for insert to authenticated with check (public.has_role('manager','accountant','warehouse','bookings'));
create policy w_cust_u on public.customers for update to authenticated using (public.has_role('manager','accountant'));
create policy w_supp_i on public.suppliers for insert to authenticated with check (public.has_role('manager','accountant'));
create policy w_supp_u on public.suppliers for update to authenticated using (public.has_role('manager','accountant'));

-- الحركات: قراية بس، والكتابة من خلال الـ functions
create policy r_book  on public.bookings      for select to authenticated using (public.has_role('manager','accountant','bookings','warehouse'));
create policy r_bookl on public.booking_lines for select to authenticated using (public.has_role('manager','accountant','bookings','warehouse'));
create policy r_inv   on public.invoices      for select to authenticated using (public.my_role() is not null);
create policy r_invl  on public.invoice_lines for select to authenticated using (public.my_role() is not null);
create policy r_pur   on public.purchases      for select to authenticated using (public.has_role('manager','accountant','warehouse'));
create policy r_purl  on public.purchase_lines for select to authenticated using (public.has_role('manager','accountant','warehouse'));
create policy r_pr    on public.price_requests for select to authenticated using (public.has_role('manager','accountant'));
create policy r_sm    on public.stock_moves    for select to authenticated using (public.has_role('manager','accountant','warehouse'));
create policy r_cp    on public.customer_payments for select to authenticated using (public.has_role('manager','accountant'));
create policy r_sp    on public.supplier_payments for select to authenticated using (public.has_role('manager','accountant'));
create policy w_cp    on public.customer_payments for insert to authenticated with check (public.has_role('manager','accountant') and status = 'posted');
create policy w_sp    on public.supplier_payments for insert to authenticated with check (public.has_role('manager','accountant') and status = 'posted');
create policy r_audit on public.audit_log for select to authenticated using (public.has_role('manager'));
