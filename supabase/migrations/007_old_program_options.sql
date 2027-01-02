-- 007: خيارات برنامج المحاسب القديم
--   دفع جوه فاتورة البيع/الشراء، ربط عميل بمورد (رصيد واحد)، المصروفات على العربيات،
--   الخزنة (إشعار استلام / صرف نقدية)، سعر القطاعي ونوع البيع.
-- مفيش مسح لأي حاجة قديمة؛ كله إضافات.

-- ---------- أعمدة جديدة ----------
alter table public.customer_payments add column if not exists invoice_id bigint references public.invoices(id);
alter table public.supplier_payments add column if not exists purchase_id bigint references public.purchases(id);
alter table public.products  add column if not exists retail_price numeric(14,2) not null default 0;   -- سعر القطاعي
alter table public.invoices  add column if not exists sale_type text not null default 'جملة' check (sale_type in ('جملة','قطاعي'));
-- الطرف اللي بيبيع ويشتري: العميل مربوط بمورد ورصيدهم واحد
alter table public.customers add column if not exists supplier_id int unique references public.suppliers(id);

-- ---------- بنود المصروفات (المدير بس يديرها) ----------
create table if not exists public.expense_items (
  id serial primary key,
  name text unique not null,
  needs_vehicle boolean not null default false,   -- لازم يتسجل على عربية
  active boolean not null default true
);
insert into public.expense_items(name, needs_vehicle) values
  ('بنزين', true), ('جاز', true), ('زيت', true), ('صيانة عربية', true), ('كاوتش', true), ('ترخيص ومخالفات', true),
  ('فطار وغدا', false), ('شحن خطوط', false), ('مرتبات', false), ('سلف', false), ('إيجار', false),
  ('كهرباء ومياه', false), ('خصومات مسموح بها', false), ('أخرى', false)
on conflict (name) do nothing;

create table if not exists public.expenses (
  id bigserial primary key,
  exp_date date not null default public.cairo_today(),
  item_id int not null references public.expense_items(id),
  amount numeric(14,2) not null check (amount > 0),
  vehicle_id int references public.vehicles(id),
  person_id int references public.people(id),        -- السواق / الموظف
  method text not null default 'cash' check (method in ('cash','transfer','wallet','cheque','other')),
  notes text,
  status text not null default 'posted' check (status in ('posted','cancelled')),
  cancel_reason text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create or replace function public.expense_vehicle_check() returns trigger
language plpgsql as $$
begin
  if new.vehicle_id is null and (select needs_vehicle from public.expense_items where id = new.item_id) then
    raise exception 'المصروف ده لازم يتسجل على عربية';
  end if;
  return new;
end $$;
drop trigger if exists expenses_vehicle on public.expenses;
create trigger expenses_vehicle before insert on public.expenses for each row execute function public.expense_vehicle_check();

-- ---------- إشعارات نقدية يدوية (مش لعميل ولا مورد: رصيد أول المدة، إيداع، سحب...) ----------
create table if not exists public.cash_vouchers (
  id bigserial primary key,
  kind text not null check (kind in ('in','out')),
  v_date date not null default public.cairo_today(),
  party text not null,                 -- المستلم منه / المصروف له
  statement text,                      -- البيان
  amount numeric(14,2) not null check (amount > 0),
  notes text,
  status text not null default 'posted' check (status in ('posted','cancelled')),
  cancel_reason text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

-- سجل + منع مسح + صلاحيات
do $$
declare t text;
begin
  foreach t in array array['expense_items','expenses','cash_vouchers'] loop
    execute format('drop trigger if exists %I_audit on public.%I', t, t);
    execute format('drop trigger if exists %I_nodelete on public.%I', t, t);
    execute format('create trigger %I_audit after insert or update on public.%I for each row execute function public.audit_trigger()', t, t);
    execute format('create trigger %I_nodelete before delete on public.%I for each row execute function public.no_delete()', t, t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
grant select, insert, update on public.expense_items, public.expenses, public.cash_vouchers to authenticated;
grant usage on all sequences in schema public to authenticated;

drop policy if exists r_expi on public.expense_items;
drop policy if exists w_expi_i on public.expense_items;
drop policy if exists w_expi_u on public.expense_items;
create policy r_expi   on public.expense_items for select to authenticated using (public.has_role('manager','accountant'));
create policy w_expi_i on public.expense_items for insert to authenticated with check (public.has_role('manager'));
create policy w_expi_u on public.expense_items for update to authenticated using (public.has_role('manager'));
drop policy if exists r_exp on public.expenses;
drop policy if exists w_exp on public.expenses;
create policy r_exp on public.expenses for select to authenticated using (public.has_role('manager','accountant'));
create policy w_exp on public.expenses for insert to authenticated with check (public.has_role('manager','accountant') and status = 'posted');
drop policy if exists r_cv on public.cash_vouchers;
drop policy if exists w_cv on public.cash_vouchers;
create policy r_cv on public.cash_vouchers for select to authenticated using (public.has_role('manager','accountant'));
create policy w_cv on public.cash_vouchers for insert to authenticated with check (public.has_role('manager','accountant') and status = 'posted');

-- الإلغاء (بسبب) لكل أنواع الحركات المالية
create or replace function public.cancel_payment(p_table text, p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_role('accountant','manager');
  if coalesce(trim(p_reason),'') = '' then raise exception 'لازم تكتب السبب'; end if;
  if p_table = 'customer' then
    update customer_payments set status = 'cancelled', cancel_reason = p_reason where id = p_id and status = 'posted';
  elsif p_table = 'supplier' then
    update supplier_payments set status = 'cancelled', cancel_reason = p_reason where id = p_id and status = 'posted';
  elsif p_table = 'expense' then
    update expenses set status = 'cancelled', cancel_reason = p_reason where id = p_id and status = 'posted';
  elsif p_table = 'voucher' then
    update cash_vouchers set status = 'cancelled', cancel_reason = p_reason where id = p_id and status = 'posted';
  else raise exception 'نوع غير معروف';
  end if;
end $$;

-- ---------- الخزنة: بتتحسب لوحدها من النقدي بس ----------
drop view if exists public.v_treasury;
create view public.v_treasury with (security_invoker = true) as
select 'customer'::text as src, p.id, ('ق-' || p.id) as voucher, p.pay_date as v_date, c.name as party,
       case when p.invoice_id is not null then 'دفع مع فاتورة' else 'تحصيل من عميل' end as statement,
       p.amount as cash_in, 0::numeric as cash_out, p.notes, p.created_at, p.created_by
  from customer_payments p join customers c on c.id = p.customer_id
 where p.status = 'posted' and p.kind = 'payment' and p.method = 'cash'
union all
select 'supplier', p.id, 'ص-' || p.id, p.pay_date, s.name,
       case when p.purchase_id is not null then 'دفع مع فاتورة شراء' else 'سداد لمورد' end,
       0, p.amount, p.notes, p.created_at, p.created_by
  from supplier_payments p join suppliers s on s.id = p.supplier_id
 where p.status = 'posted' and p.method = 'cash'
union all
select 'expense', e.id, 'م-' || e.id, e.exp_date,
       coalesce(v.name, pp.name, '—'), 'مصروف: ' || i.name, 0, e.amount, e.notes, e.created_at, e.created_by
  from expenses e join expense_items i on i.id = e.item_id
  left join vehicles v on v.id = e.vehicle_id left join people pp on pp.id = e.person_id
 where e.status = 'posted' and e.method = 'cash'
union all
select 'voucher', x.id, case when x.kind = 'in' then 'إ.س-' else 'إ.ص-' end || x.id, x.v_date, x.party,
       coalesce(x.statement, case when x.kind = 'in' then 'استلام نقدية' else 'صرف نقدية' end),
       case when x.kind = 'in' then x.amount else 0 end, case when x.kind = 'out' then x.amount else 0 end,
       x.notes, x.created_at, x.created_by
  from cash_vouchers x
 where x.status = 'posted';
grant select on public.v_treasury to authenticated;

-- ---------- اعتماد فاتورة البيع: + دفع + نوع البيع ----------
-- p = {..., paid, pay_method, sale_type}
create or replace function public.approve_invoice(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare iid bigint; ino bigint; ln jsonb; mid bigint; pr record; st text; paid numeric;
begin
  perform public.require_role('accountant','manager');
  if jsonb_array_length(coalesce(p->'lines','[]')) = 0 then raise exception 'الفاتورة فاضية'; end if;
  if coalesce(trim(p->>'approver_name'),'') = '' then raise exception 'اختار اسم المحاسب الشغال'; end if;
  paid := coalesce((p->>'paid')::numeric, 0);
  if paid < 0 then raise exception 'المدفوع مينفعش يبقى بالسالب'; end if;
  iid := (p->>'id')::bigint;

  if iid is not null then
    select status into st from invoices where id = iid for update;
    if st is distinct from 'pending' then raise exception 'الفاتورة دي مش مستنية اعتماد'; end if;
    update invoice_lines set active = false where invoice_id = iid and active;
    update invoices set customer_id = (p->>'customer_id')::int,
                        driver_id = (p->>'driver_id')::int,
                        rep_id = coalesce((p->>'rep_id')::int, rep_id),
                        discount = coalesce((p->>'discount')::numeric, 0),
                        notes = p->>'notes',
                        sale_type = coalesce(nullif(p->>'sale_type',''), sale_type)
     where id = iid;
  else
    insert into invoices(customer_id, driver_id, rep_id, discount, notes, source, status, sale_type)
    values ((p->>'customer_id')::int, (p->>'driver_id')::int,
            coalesce((p->>'rep_id')::int, (select rep_id from customers where id = (p->>'customer_id')::int)),
            coalesce((p->>'discount')::numeric, 0), p->>'notes', 'accountant', 'pending',
            coalesce(nullif(p->>'sale_type',''), 'جملة'))
    returning id into iid;
  end if;

  for mid in select (x)::bigint from jsonb_array_elements_text(coalesce(p->'merge_ids','[]')) x loop
    if mid = iid then continue; end if;
    update invoices set status = 'merged', merged_into = iid where id = mid and status = 'pending';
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

  if paid > 0 then
    insert into customer_payments(customer_id, amount, kind, method, invoice_id, notes)
    values ((p->>'customer_id')::int, paid, 'payment', coalesce(nullif(p->>'pay_method',''), 'cash'), iid,
            'دفع مع فاتورة رقم ' || ino);
  end if;

  return jsonb_build_object('id', iid, 'invoice_no', ino);
end $$;

-- إلغاء الفاتورة بيلغي كمان الدفع اللي اتسجل معاها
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
    update customer_payments set status = 'cancelled', cancel_reason = 'إلغاء الفاتورة: ' || trim(p_reason)
     where invoice_id = p_id and status = 'posted';
  end if;
  update invoices set status = 'cancelled', cancel_reason = trim(p_reason), delivered_ack_at = null, delivered_ack_by = null
   where id = p_id;
end $$;

-- ---------- فاتورة الشراء: + دفع، والطيور من غير طلب اعتماد سعر ----------
create or replace function public.post_purchase(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare pid bigint; ln jsonb; pr record; ex date; wid int; paid numeric;
begin
  perform public.require_role('accountant','manager');
  if jsonb_array_length(coalesce(p->'lines','[]')) = 0 then raise exception 'الفاتورة فاضية'; end if;
  paid := coalesce((p->>'paid')::numeric, 0);
  if paid < 0 then raise exception 'المدفوع مينفعش يبقى بالسالب'; end if;
  wid := coalesce((p->>'warehouse_id')::int, 1);
  insert into purchases(supplier_id, warehouse_id, supplier_invoice_no, purchase_date, notes, discount)
  values ((p->>'supplier_id')::int, wid, p->>'supplier_invoice_no',
          coalesce((p->>'purchase_date')::date, cairo_today()), p->>'notes', coalesce((p->>'discount')::numeric, 0))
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
  if paid > 0 then
    insert into supplier_payments(supplier_id, amount, method, purchase_id, pay_date, notes)
    values ((p->>'supplier_id')::int, paid, coalesce(nullif(p->>'pay_method',''), 'cash'), pid,
            coalesce((p->>'purchase_date')::date, cairo_today()), 'دفع مع فاتورة شراء ' || coalesce(p->>'supplier_invoice_no', pid::text));
  end if;
  return pid;
end $$;

grant execute on all functions in schema public to authenticated;
