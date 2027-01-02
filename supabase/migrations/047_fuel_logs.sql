-- 047: جاز العربيات على حساب البنزينة (بنزينة شرنقاش)
--   كل تفويلة بتتسجل هنا: البنزينة + العربية + اللترات × سعر اللتر. بتزود حساب البنزينة على طول (مستحق لها)
--   لكن مش مصروف: مبتظهرش في المصروفات ولا الأرباح ولا التصفية.
--   آخر الشهر: post_fuel_month بيحوّل كل التفويلات المفتوحة في الفترة لمصروف آجل واحد لكل عربية (expenses.supplier_id)
--   والتفويلات تتقفل (status = 'posted'). رصيد المورد بيحسب المفتوح بس، فمفيش ازدواج.
--   إضافة آمنة: جدول جديد + إعادة تعريف v_supplier_balance بنفس الأعمدة + سطر زيادة.

create table if not exists public.fuel_logs (
  id bigserial primary key,
  log_date date not null default cairo_today(),
  supplier_id int not null references public.suppliers(id),
  vehicle_id int not null references public.vehicles(id),
  item_id int references public.expense_items(id),
  person_id int references public.people(id),
  liters numeric(12,2) not null check (liters > 0),
  price numeric(12,2) not null check (price > 0),
  amount numeric(14,2) generated always as (round(liters * price, 2)) stored,
  notes text,
  status text not null default 'open' check (status in ('open','posted','cancelled')),
  expense_id bigint references public.expenses(id),
  posted_at timestamptz, posted_by uuid,
  cancel_reason text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists fuel_logs_open on public.fuel_logs(supplier_id, log_date) where status = 'open';
create index if not exists fuel_logs_vehicle on public.fuel_logs(vehicle_id, log_date);

alter table public.fuel_logs enable row level security;
drop policy if exists r_fuel on public.fuel_logs;
create policy r_fuel on public.fuel_logs for select using (has_role('manager','accountant','gm'));
drop policy if exists w_fuel on public.fuel_logs;
create policy w_fuel on public.fuel_logs for insert with check (has_role('manager','accountant') and status = 'open');
-- التعديل (إلغاء/تحويل) من الدوال بس

drop trigger if exists fuel_logs_audit on public.fuel_logs;
create trigger fuel_logs_audit after insert or update on public.fuel_logs for each row execute function audit_trigger();
drop trigger if exists fuel_logs_nodelete on public.fuel_logs;
create trigger fuel_logs_nodelete before delete on public.fuel_logs for each row execute function no_delete();

-- إلغاء تفويلة مفتوحة
create or replace function public.cancel_fuel_log(p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('manager','accountant') then raise exception 'مش مسموح'; end if;
  if coalesce(trim(p_reason),'') = '' then raise exception 'اكتب السبب'; end if;
  update fuel_logs set status = 'cancelled', cancel_reason = p_reason where id = p_id and status = 'open';
  if not found then raise exception 'التفويلة دي اتحولت مصروف أو اتلغت قبل كده'; end if;
end $$;

-- تحويل الشهر: كل المفتوح للبنزينة في الفترة ← مصروف آجل واحد لكل عربية في تاريخ p_date
create or replace function public.post_fuel_month(p_supplier int, p_from date, p_to date, p_date date) returns int
language plpgsql security definer set search_path = public as $$
declare r record; eid bigint; n int := 0; def_item int;
begin
  if not has_role('manager','accountant') then raise exception 'مش مسموح'; end if;
  select id into def_item from expense_items where name = 'جاز' order by id limit 1;
  for r in
    select vehicle_id, coalesce(item_id, def_item) as item_id, sum(amount) amt, sum(liters) lit, count(*) cnt, array_agg(id) ids
    from fuel_logs where supplier_id = p_supplier and status = 'open' and log_date between p_from and p_to
    group by 1, 2 order by 1
  loop
    insert into expenses(exp_date, item_id, amount, vehicle_id, supplier_id, notes)
    values (p_date, r.item_id, r.amt, r.vehicle_id, p_supplier,
            format('جاز من %s إلى %s: %s لتر (%s تفويلة)', p_from, p_to, trim(to_char(r.lit, 'FM999999990.##')), r.cnt))
    returning id into eid;
    update fuel_logs set status = 'posted', expense_id = eid, posted_at = now(), posted_by = auth.uid() where id = any(r.ids);
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'مفيش تفويلات مفتوحة في الفترة دي'; end if;
  return n;
end $$;
revoke execute on function public.post_fuel_month(int, date, date, date) from anon;
revoke execute on function public.cancel_fuel_log(bigint, text) from anon;

-- رصيد المورد = ... + التفويلات المفتوحة (لسه متحولتش مصروف)
create or replace view public.v_supplier_balance with (security_invoker = true) as
select s.id as supplier_id, s.name,
  s.opening_balance
  + coalesce((select sum(case when pu.is_return then -1 else 1 end * l.qty * l.cost) from purchases pu join purchase_lines l on l.purchase_id = pu.id where pu.supplier_id = s.id and pu.status = 'posted'), 0)
  - coalesce((select sum(pu.discount) from purchases pu where pu.supplier_id = s.id and pu.status = 'posted'), 0)
  + coalesce((select sum(e.amount) from expenses e where e.supplier_id = s.id and e.status = 'posted'), 0)
  - coalesce((select sum(p.amount) from supplier_payments p where p.supplier_id = s.id and p.status = 'posted'), 0)
  + coalesce((select sum(f.amount) from fuel_logs f where f.supplier_id = s.id and f.status = 'open'), 0) as balance
from suppliers s
where public.has_role('manager','accountant','gm');

-- لو المصروف الشهري اتلغى: التفويلات بتاعته ترجع مفتوحة (على حساب البنزينة تاني)
create or replace function public.fuel_reopen_on_cancel() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    update fuel_logs set status = 'open', expense_id = null, posted_at = null, posted_by = null where expense_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists expenses_fuel_reopen on public.expenses;
create trigger expenses_fuel_reopen after update of status on public.expenses for each row execute function fuel_reopen_on_cancel();
