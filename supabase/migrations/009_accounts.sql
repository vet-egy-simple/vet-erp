-- 009: الحسابات (خزن، محافظ، بنوك، عهدة السواقين) — كل حركة فلوس ليها طرفين
--   الطرف (عميل/مورد/مصروف) + الحساب اللي الفلوس دخلت فيه أو طلعت منه.
--   رصيد كل حساب بيتحسب من الحركات. مفيش تعديل ولا مسح، الإلغاء بسبب.
-- يتشغل بعد 008.

create table if not exists public.accounts (
  id serial primary key,
  name text unique not null,
  kind text not null check (kind in ('cash','wallet','bank','custody')),   -- خزنة / محفظة / بنك / عهدة
  holder_id int references public.people(id),     -- مع مين (السواق في العهدة)
  number text,                                    -- رقم المحفظة أو الحساب
  opening_balance numeric(14,2) not null default 0,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists accounts_one_custody on public.accounts(holder_id) where kind = 'custody';

insert into public.accounts(name, kind) values
  ('الخزنة الرئيسية', 'cash'), ('محافظ (حركات قديمة)', 'wallet'), ('تحويلات بنكية (حركات قديمة)', 'bank'), ('شيكات وأخرى (حركات قديمة)', 'bank')
on conflict (name) do nothing;
-- عهدة لكل سواق
insert into public.accounts(name, kind, holder_id, active)
select 'عهدة ' || p.name, 'custody', p.id, p.active from public.people p
 where p.kind = 'driver' and not exists (select 1 from public.accounts a where a.kind = 'custody' and a.holder_id = p.id)
on conflict (name) do nothing;

create or replace function public.driver_custody() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'driver' and not exists (select 1 from accounts where kind = 'custody' and holder_id = new.id) then
    insert into accounts(name, kind, holder_id) values ('عهدة ' || new.name, 'custody', new.id) on conflict (name) do nothing;
  end if;
  return new;
end $$;
drop trigger if exists people_driver_custody on public.people;
create trigger people_driver_custody after insert on public.people for each row execute function public.driver_custody();

create table if not exists public.account_transfers (
  id bigserial primary key,
  t_date date not null default public.cairo_today(),
  from_id int not null references public.accounts(id),
  to_id int not null references public.accounts(id),
  amount numeric(14,2) not null check (amount > 0),
  notes text,
  status text not null default 'posted' check (status in ('posted','cancelled')),
  cancel_reason text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (from_id <> to_id)
);

alter table public.customer_payments add column if not exists account_id int references public.accounts(id);
alter table public.supplier_payments add column if not exists account_id int references public.accounts(id);
alter table public.expenses          add column if not exists account_id int references public.accounts(id);
alter table public.cash_vouchers     add column if not exists account_id int references public.accounts(id);

-- الحركات القديمة: على حساب حسب طريقة الدفع
create or replace function public.account_for_method(m text) returns int
language sql stable set search_path = public as $$
  select id from accounts where name = case m when 'cash' then 'الخزنة الرئيسية' when 'wallet' then 'محافظ (حركات قديمة)'
    when 'transfer' then 'تحويلات بنكية (حركات قديمة)' else 'شيكات وأخرى (حركات قديمة)' end
$$;
update public.customer_payments set account_id = public.account_for_method(method) where account_id is null and kind = 'payment';
update public.supplier_payments set account_id = public.account_for_method(method) where account_id is null;
update public.expenses          set account_id = public.account_for_method(method) where account_id is null;
update public.cash_vouchers     set account_id = public.account_for_method('cash') where account_id is null;

-- أي حركة جديدة من غير حساب: لو اتحصلت مع سواق تروح عهدته، غير كده حسب طريقة الدفع.
-- وطريقة الدفع بتتظبط من نوع الحساب.
create or replace function public.money_account() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text;
begin
  if tg_table_name = 'cash_vouchers' then
    if new.account_id is null then new.account_id := account_for_method('cash'); end if;
    return new;
  end if;
  if tg_table_name = 'customer_payments' then
    if new.kind <> 'payment' then new.account_id := null; return new; end if;
    if new.account_id is null and new.collector_id is not null then
      select id into new.account_id from accounts where kind = 'custody' and holder_id = new.collector_id and active;
    end if;
  end if;
  if new.account_id is null then new.account_id := account_for_method(new.method); end if;
  select kind into k from accounts where id = new.account_id;
  if k = 'wallet' then new.method := 'wallet';
  elsif k = 'bank' then if new.method not in ('transfer','cheque','other') then new.method := 'transfer'; end if;
  else new.method := 'cash';
  end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['customer_payments','supplier_payments','expenses','cash_vouchers'] loop
    execute format('drop trigger if exists %I_account on public.%I', t, t);
    execute format('create trigger %I_account before insert on public.%I for each row execute function public.money_account()', t, t);
  end loop;
  foreach t in array array['accounts','account_transfers'] loop
    execute format('drop trigger if exists %I_audit on public.%I', t, t);
    execute format('drop trigger if exists %I_nodelete on public.%I', t, t);
    execute format('create trigger %I_audit after insert or update on public.%I for each row execute function public.audit_trigger()', t, t);
    execute format('create trigger %I_nodelete before delete on public.%I for each row execute function public.no_delete()', t, t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
grant select, insert, update on public.accounts, public.account_transfers to authenticated;
grant usage on all sequences in schema public to authenticated;
drop policy if exists r_acc on public.accounts;
drop policy if exists w_acc_i on public.accounts;
drop policy if exists w_acc_u on public.accounts;
create policy r_acc   on public.accounts for select to authenticated using (public.has_role('manager','accountant'));
create policy w_acc_i on public.accounts for insert to authenticated with check (public.has_role('manager'));
create policy w_acc_u on public.accounts for update to authenticated using (public.has_role('manager'));
drop policy if exists r_tr on public.account_transfers;
drop policy if exists w_tr on public.account_transfers;
create policy r_tr on public.account_transfers for select to authenticated using (public.has_role('manager','accountant'));
create policy w_tr on public.account_transfers for insert to authenticated with check (public.has_role('manager','accountant') and status = 'posted');

-- الإلغاء بسبب (+ التحويلات)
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
  elsif p_table = 'transfer' then
    update account_transfers set status = 'cancelled', cancel_reason = p_reason where id = p_id and status = 'posted';
  else raise exception 'نوع غير معروف';
  end if;
end $$;

-- ---------- كل حركات الحسابات (وارد / منصرف لكل حساب) ----------
drop view if exists public.v_account_balance;
drop view if exists public.v_account_moves;
create view public.v_account_moves with (security_invoker = true) as
select p.account_id, 'customer'::text as src, p.id, ('ق-' || p.id) as voucher, p.pay_date as v_date, c.name as party,
       case when p.invoice_id is not null then 'دفع مع فاتورة' else 'تحصيل من عميل' end
         || coalesce(' (مع ' || (select name from people where id = p.collector_id) || ')', '') as statement,
       p.amount as amt_in, 0::numeric as amt_out, p.notes, p.created_at
  from customer_payments p join customers c on c.id = p.customer_id
 where p.status = 'posted' and p.kind = 'payment' and p.account_id is not null
union all
select p.account_id, 'supplier', p.id, 'ص-' || p.id, p.pay_date, s.name,
       case when p.purchase_id is not null then 'دفع مع فاتورة شراء' else 'سداد لمورد' end, 0, p.amount, p.notes, p.created_at
  from supplier_payments p join suppliers s on s.id = p.supplier_id
 where p.status = 'posted' and p.account_id is not null
union all
select e.account_id, 'expense', e.id, 'م-' || e.id, e.exp_date, coalesce(v.name, pp.name, '—'), 'مصروف: ' || i.name, 0, e.amount, e.notes, e.created_at
  from expenses e join expense_items i on i.id = e.item_id
  left join vehicles v on v.id = e.vehicle_id left join people pp on pp.id = e.person_id
 where e.status = 'posted' and e.account_id is not null
union all
select x.account_id, 'voucher', x.id, case when x.kind = 'in' then 'إ.س-' else 'إ.ص-' end || x.id, x.v_date, x.party,
       coalesce(x.statement, case when x.kind = 'in' then 'استلام نقدية' else 'صرف نقدية' end),
       case when x.kind = 'in' then x.amount else 0 end, case when x.kind = 'out' then x.amount else 0 end, x.notes, x.created_at
  from cash_vouchers x where x.status = 'posted' and x.account_id is not null
union all
select t.from_id, 'transfer', t.id, 'ت-' || t.id, t.t_date, a.name, 'تحويل إلى ' || a.name, 0, t.amount, t.notes, t.created_at
  from account_transfers t join accounts a on a.id = t.to_id where t.status = 'posted'
union all
select t.to_id, 'transfer', t.id, 'ت-' || t.id, t.t_date, a.name, 'تحويل من ' || a.name, t.amount, 0, t.notes, t.created_at
  from account_transfers t join accounts a on a.id = t.from_id where t.status = 'posted';

create view public.v_account_balance with (security_invoker = true) as
select a.id as account_id, a.name, a.kind, a.holder_id, a.number, a.active, a.opening_balance,
       a.opening_balance + coalesce((select sum(m.amt_in - m.amt_out) from public.v_account_moves m where m.account_id = a.id), 0) as balance,
       (select max(m.v_date) from public.v_account_moves m where m.account_id = a.id) as last_move
  from public.accounts a;
grant select on public.v_account_moves, public.v_account_balance to authenticated;

-- ---------- الدفع مع الفاتورة بيقبل الحساب (pay_account) ----------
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
    insert into customer_payments(customer_id, amount, kind, method, invoice_id, account_id, notes)
    values ((p->>'customer_id')::int, paid, 'payment', coalesce(nullif(p->>'pay_method',''), 'cash'), iid, nullif(p->>'pay_account','')::int,
            'دفع مع فاتورة رقم ' || ino);
  end if;

  return jsonb_build_object('id', iid, 'invoice_no', ino);
end $$;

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
    insert into supplier_payments(supplier_id, amount, method, purchase_id, account_id, pay_date, notes)
    values ((p->>'supplier_id')::int, paid, coalesce(nullif(p->>'pay_method',''), 'cash'), pid, nullif(p->>'pay_account','')::int,
            coalesce((p->>'purchase_date')::date, cairo_today()), 'دفع مع فاتورة شراء ' || coalesce(p->>'supplier_invoice_no', pid::text));
  end if;
  return pid;
end $$;

grant execute on all functions in schema public to authenticated;
