-- 015: دور «المراجع» (يوسف) + مرتجع آخر اليوم:
--   المراجع يشوف كل فواتير المخزن (اعتمدت ولا لسه)، وآخر اليوم يطلب رجوع الفواتير اللي متباعتش للمخزن.
--   المحاسب (عمر / إبراهيم) يأكد ← الفاتورة تتقفل «مرتجع للمخزن» من غير ما المخزون يتأثر (عشان مكانتش اتعتمدت).
--   وتظهر عند أمين المخزن في «راجعلك» عشان يأكد إنه استلم البضاعة.
-- يتشغل مرة واحدة بعد 014 (وآمن لو اتكرر).

-- 1) دور جديد: reviewer
do $$ declare c text; begin
  select conname into c from pg_constraint where conrelid = 'public.profiles'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%role%';
  if c is not null then execute 'alter table public.profiles drop constraint ' || quote_ident(c); end if;
end $$;
alter table public.profiles add constraint profiles_role_check check (role in ('manager','accountant','warehouse','bookings','crm','reviewer'));

-- يوسف يبقى مراجع (لو فيه يوزر محاسب واحد بس اسمه فيه «يوسف»)
do $$ declare n int; begin
  select count(*) into n from public.profiles where active and role = 'accountant' and full_name like '%يوسف%';
  if n = 1 then update public.profiles set role = 'reviewer' where active and role = 'accountant' and full_name like '%يوسف%';
  else raise notice 'مالقيتش يوزر واحد بس اسمه يوسف (لقيت %). غيّر دوره من شاشة المستخدمين.', n; end if;
end $$;

-- 2) طلب الرجوع وتأكيده
alter table public.invoices add column if not exists return_requested_at timestamptz;
alter table public.invoices add column if not exists return_requested_by uuid;
alter table public.invoices add column if not exists returned_at timestamptz;
alter table public.invoices add column if not exists returned_by uuid;

create or replace function public.request_return(p_ids bigint[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform public.require_role('reviewer','manager');
  update invoices set return_requested_at = now(), return_requested_by = auth.uid()
   where id = any(p_ids) and status = 'pending' and return_requested_at is null;
  get diagnostics n = row_count; return n;
end $$;

-- تراجع المراجع عن الطلب (قبل ما المحاسب يأكد)
create or replace function public.withdraw_return(p_ids bigint[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform public.require_role('reviewer','manager');
  update invoices set return_requested_at = null, return_requested_by = null
   where id = any(p_ids) and status = 'pending' and return_requested_at is not null;
  get diagnostics n = row_count; return n;
end $$;

-- تأكيد المحاسب: الفاتورة تتقفل مرتجع (مفيش حركة مخزون لأنها متعتمدتش)، وتروح «راجعلك» عند أمين المخزن
create or replace function public.confirm_return(p_ids bigint[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform public.require_role('accountant','manager');
  update invoices set status = 'cancelled', cancel_reason = 'مرتجع للمخزن (مراجعة آخر اليوم)',
                      returned_at = now(), returned_by = auth.uid(), delivered_ack_at = null, delivered_ack_by = null
   where id = any(p_ids) and status = 'pending' and return_requested_at is not null;
  get diagnostics n = row_count; return n;
end $$;

revoke all on function public.request_return(bigint[]) from public, anon;
revoke all on function public.withdraw_return(bigint[]) from public, anon;
revoke all on function public.confirm_return(bigint[]) from public, anon;
grant execute on function public.request_return(bigint[]) to authenticated;
grant execute on function public.withdraw_return(bigint[]) to authenticated;
grant execute on function public.confirm_return(bigint[]) to authenticated;
