-- 021: النقديات (نقدية السواق آخر اليوم) + صفحة العهد (صرف/تصفية) — لازم يتشغل بعد 020
-- نقدية السواق: كل عميل اداله كام + مصروفاته، والباقي بيدخل الخزنة باسم «نقدية <السواق>».
--   التحصيل بيتسجل تحصيل عادي على العميل (بيخصم من مديونيته، والزيادة عن فاتورة اليوم بتخصم من القديم تلقائي لأن الرصيد واحد)
--   والمصروفات مصروفات عادية على العربية، وكله على الحساب اللي اختاره المحاسب (الخزنة).

create table if not exists public.driver_cash (
  id bigserial primary key,
  biz_date date not null,
  driver_id int not null references public.people(id),
  account_id int not null references public.accounts(id),
  collected numeric(14,2) not null default 0,
  spent numeric(14,2) not null default 0,
  net numeric(14,2) not null default 0,          -- اللي اتورد = التحصيل − المصروفات
  notes text,
  status text not null default 'posted' check (status in ('posted','cancelled')),
  cancel_reason text, cancelled_by uuid, cancelled_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists driver_cash_day on public.driver_cash(biz_date, driver_id);
alter table public.customer_payments add column if not exists cash_id bigint references public.driver_cash(id);
alter table public.expenses add column if not exists cash_id bigint references public.driver_cash(id);
alter table public.expenses add column if not exists custody_id int references public.accounts(id);

do $$
begin
  drop trigger if exists driver_cash_audit on public.driver_cash;
  drop trigger if exists driver_cash_nodelete on public.driver_cash;
  create trigger driver_cash_audit after insert or update on public.driver_cash for each row execute function public.audit_trigger();
  create trigger driver_cash_nodelete before delete on public.driver_cash for each row execute function public.no_delete();
end $$;
alter table public.driver_cash enable row level security;
grant select on public.driver_cash to authenticated;
drop policy if exists r_dcash on public.driver_cash;
create policy r_dcash on public.driver_cash for select to authenticated using (public.has_role('manager','accountant'));

-- p: {biz_date, driver_id, account_id, notes, payments:[{customer_id, amount, notes}], expenses:[{item_id, amount, vehicle_id, notes}]}
create or replace function public.post_driver_cash(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d date := coalesce((p->>'biz_date')::date, cairo_today()); drv int := (p->>'driver_id')::int; acc int := (p->>'account_id')::int;
  cid bigint; x jsonb; col numeric := 0; sp numeric := 0; nm text; a numeric;
begin
  perform require_role('manager','accountant');
  if is_month_closed(d) then raise exception 'الشهر ده مقفول'; end if;
  select name into nm from people where id = drv;
  if nm is null then raise exception 'اختار السواق'; end if;
  if not exists(select 1 from accounts where id = acc and active and kind <> 'custody') then raise exception 'اختار الخزنة اللي الفلوس هتدخلها'; end if;
  if jsonb_array_length(coalesce(p->'payments', '[]')) + jsonb_array_length(coalesce(p->'expenses', '[]')) = 0 then raise exception 'مفيش ولا سطر'; end if;
  insert into driver_cash(biz_date, driver_id, account_id, notes) values (d, drv, acc, nullif(p->>'notes', '')) returning id into cid;
  for x in select * from jsonb_array_elements(coalesce(p->'payments', '[]')) loop
    a := (x->>'amount')::numeric;
    if a is null or a <= 0 then raise exception 'مبلغ غلط في التحصيل'; end if;
    if not exists(select 1 from customers where id = (x->>'customer_id')::int) then raise exception 'عميل مش موجود'; end if;
    insert into customer_payments(customer_id, pay_date, amount, kind, collector_id, account_id, notes, cash_id)
    values ((x->>'customer_id')::int, d, a, 'payment', drv, acc, coalesce(nullif(x->>'notes', ''), 'نقدية ' || nm), cid);
    col := col + a;
  end loop;
  for x in select * from jsonb_array_elements(coalesce(p->'expenses', '[]')) loop
    a := (x->>'amount')::numeric;
    if a is null or a <= 0 then raise exception 'مبلغ غلط في المصروفات'; end if;
    insert into expenses(exp_date, item_id, amount, vehicle_id, person_id, account_id, notes, cash_id)
    values (d, (x->>'item_id')::int, a, nullif(x->>'vehicle_id', '')::int, drv, acc, coalesce(nullif(x->>'notes', ''), 'نقدية ' || nm), cid);
    sp := sp + a;
  end loop;
  update driver_cash set collected = col, spent = sp, net = col - sp where id = cid;
  return jsonb_build_object('id', cid, 'collected', col, 'spent', sp, 'net', col - sp);
end $$;

create or replace function public.cancel_driver_cash(p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare r driver_cash;
begin
  perform require_role('manager','accountant');
  if coalesce(trim(p_reason), '') = '' then raise exception 'اكتب السبب'; end if;
  select * into r from driver_cash where id = p_id for update;
  if r.id is null or r.status <> 'posted' then raise exception 'النقدية دي مش موجودة أو اتلغت'; end if;
  if is_month_closed(r.biz_date) then raise exception 'الشهر ده مقفول'; end if;
  update customer_payments set status = 'cancelled', cancel_reason = 'إلغاء نقدية: ' || p_reason where cash_id = p_id and status = 'posted';
  update expenses set status = 'cancelled', cancel_reason = 'إلغاء نقدية: ' || p_reason where cash_id = p_id and status = 'posted';
  update driver_cash set status = 'cancelled', cancel_reason = p_reason, cancelled_by = auth.uid(), cancelled_at = now() where id = p_id;
end $$;

-- ---------- العهد: لأي سواق أو موظف ----------
create or replace function public.custody_account(p_person int) returns int
language plpgsql security definer set search_path = public as $$
declare aid int; nm text;
begin
  select id into aid from accounts where kind = 'custody' and holder_id = p_person;
  if aid is not null then update accounts set active = true where id = aid and not active; return aid; end if;
  select name into nm from people where id = p_person;
  if nm is null then raise exception 'الشخص مش موجود'; end if;
  insert into accounts(name, kind, holder_id) values ('عهدة ' || nm, 'custody', p_person)
  on conflict (name) do update set holder_id = excluded.holder_id returning id into aid;
  return aid;
end $$;

-- صرف عهدة: من خزنة لعهدة الشخص
create or replace function public.give_custody(p_person int, p_amount numeric, p_from int, p_date date, p_notes text) returns bigint
language plpgsql security definer set search_path = public as $$
declare aid int; tid bigint;
begin
  perform require_role('manager','accountant');
  if p_amount is null or p_amount <= 0 then raise exception 'اكتب المبلغ'; end if;
  if is_month_closed(coalesce(p_date, cairo_today())) then raise exception 'الشهر ده مقفول'; end if;
  aid := custody_account(p_person);
  insert into account_transfers(t_date, from_id, to_id, amount, notes) values (coalesce(p_date, cairo_today()), p_from, aid, p_amount, coalesce(nullif(p_notes, ''), 'صرف عهدة')) returning id into tid;
  return tid;
end $$;

-- تصفية عهدة: مصروفات اتصرفت منها + فلوس رجعت للخزنة
-- p: {person_id, date, return_amount, to_account, notes, expenses:[{item_id, amount, vehicle_id, notes}]}
create or replace function public.settle_custody(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare per int := (p->>'person_id')::int; d date := coalesce((p->>'date')::date, cairo_today()); aid int; x jsonb; sp numeric := 0; ret numeric := coalesce(nullif(p->>'return_amount', '')::numeric, 0); a numeric;
begin
  perform require_role('manager','accountant');
  if is_month_closed(d) then raise exception 'الشهر ده مقفول'; end if;
  select id into aid from accounts where kind = 'custody' and holder_id = per;
  if aid is null then raise exception 'الشخص ده ملوش عهدة'; end if;
  for x in select * from jsonb_array_elements(coalesce(p->'expenses', '[]')) loop
    a := (x->>'amount')::numeric; if a is null or a <= 0 then raise exception 'مبلغ غلط في المصروفات'; end if;
    insert into expenses(exp_date, item_id, amount, vehicle_id, person_id, account_id, notes, custody_id)
    values (d, (x->>'item_id')::int, a, nullif(x->>'vehicle_id', '')::int, per, aid, coalesce(nullif(x->>'notes', ''), 'تصفية عهدة'), aid);
    sp := sp + a;
  end loop;
  if ret < 0 then raise exception 'المبلغ الراجع مينفعش يبقى بالسالب'; end if;
  if ret > 0 then
    insert into account_transfers(t_date, from_id, to_id, amount, notes) values (d, aid, (p->>'to_account')::int, ret, coalesce(nullif(p->>'notes', ''), 'رجوع باقي العهدة'));
  end if;
  if sp = 0 and ret = 0 then raise exception 'مفيش مصروفات ولا مبلغ راجع'; end if;
  return jsonb_build_object('spent', sp, 'returned', ret);
end $$;

grant execute on function public.post_driver_cash(jsonb), public.cancel_driver_cash(bigint, text), public.custody_account(int),
  public.give_custody(int, numeric, int, date, text), public.settle_custody(jsonb) to authenticated;

-- كشف الحساب: نضيف «المحاسب» (اللي سجّل الحركة) وبيان أوضح لنقدية السواق
create or replace view public.v_account_moves with (security_invoker = true) as
select p.account_id, 'customer'::text as src, p.id, ('ق-' || p.id) as voucher, p.pay_date as v_date, c.name as party,
       case when p.cash_id is not null then 'نقدية ' || coalesce((select name from people where id = p.collector_id), 'السواق')
            when p.invoice_id is not null then 'دفع مع فاتورة' else 'تحصيل من عميل' end
         || case when p.cash_id is null then coalesce(' (مع ' || (select name from people where id = p.collector_id) || ')', '') else '' end as statement,
       p.amount as amt_in, 0::numeric as amt_out, p.notes, p.created_at, p.created_by
  from customer_payments p join customers c on c.id = p.customer_id
 where p.status = 'posted' and p.kind = 'payment' and p.account_id is not null
union all
select p.account_id, 'supplier', p.id, 'ص-' || p.id, p.pay_date, s.name,
       case when p.purchase_id is not null then 'دفع مع فاتورة شراء' else 'سداد لمورد' end, 0, p.amount, p.notes, p.created_at, p.created_by
  from supplier_payments p join suppliers s on s.id = p.supplier_id
 where p.status = 'posted' and p.account_id is not null
union all
select e.account_id, 'expense', e.id, 'م-' || e.id, e.exp_date, coalesce(v.name, pp.name, '—'), 'مصروف: ' || i.name, 0, e.amount, e.notes, e.created_at, e.created_by
  from expenses e join expense_items i on i.id = e.item_id
  left join vehicles v on v.id = e.vehicle_id left join people pp on pp.id = e.person_id
 where e.status = 'posted' and e.account_id is not null
union all
select x.account_id, 'voucher', x.id, case when x.kind = 'in' then 'إ.س-' else 'إ.ص-' end || x.id, x.v_date, x.party,
       coalesce(x.statement, case when x.kind = 'in' then 'استلام نقدية' else 'صرف نقدية' end),
       case when x.kind = 'in' then x.amount else 0 end, case when x.kind = 'out' then x.amount else 0 end, x.notes, x.created_at, x.created_by
  from cash_vouchers x where x.status = 'posted' and x.account_id is not null
union all
select t.from_id, 'transfer', t.id, 'ت-' || t.id, t.t_date, a.name, 'تحويل إلى ' || a.name, 0, t.amount, t.notes, t.created_at, t.created_by
  from account_transfers t join accounts a on a.id = t.to_id where t.status = 'posted'
union all
select t.to_id, 'transfer', t.id, 'ت-' || t.id, t.t_date, a.name, 'تحويل من ' || a.name, t.amount, 0, t.notes, t.created_at, t.created_by
  from account_transfers t join accounts a on a.id = t.from_id where t.status = 'posted';
grant select on public.v_account_moves to authenticated;
