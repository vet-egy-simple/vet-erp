-- 078: شفت المخزن. أمين المخزن يفتح ويقفل، وفواتير الشفت بتروح للمحاسب مع بعض لما يتقفل.
-- الفاتورة بتتربط بالشفت لوحدها. النسيان مش بيوقف الشغل:
--  * نسي يفتح: أول فاتورة بتفتح شفت. ولو لسه قافل من أقل من 4 ساعات، بتتضاف على الشفت اللي اتقفل (إضافة متأخرة).
--  * نسي يقفل: الشفت بيتقفل لوحده 5 الفجر (auto_closed).
create table if not exists public.wh_shifts (
  id bigserial primary key,
  opened_at timestamptz not null default now(),
  opened_by uuid references public.profiles(id),
  closed_at timestamptz,
  closed_by uuid references public.profiles(id),
  auto_opened boolean not null default false,
  auto_closed boolean not null default false,
  check (closed_at is null or closed_at >= opened_at)
);
create unique index if not exists wh_shifts_one_open on public.wh_shifts ((true)) where closed_at is null;
create index if not exists wh_shifts_opened on public.wh_shifts (opened_at desc);
alter table public.wh_shifts enable row level security;
revoke all on public.wh_shifts from anon, authenticated;
grant select on public.wh_shifts to authenticated;
drop policy if exists r_shift on public.wh_shifts;
create policy r_shift on public.wh_shifts for select to authenticated using (public.has_role('manager','accountant','warehouse','bookings','gm'));
alter table public.invoices add column if not exists shift_id bigint references public.wh_shifts(id);
create index if not exists invoices_shift on public.invoices (shift_id) where shift_id is not null;

-- يوم الشغل: من 5 الفجر لـ 5 الفجر بتوقيت القاهرة
create or replace function public._shift_close_stale() returns void
language sql security definer set search_path = public as $$
  update wh_shifts set auto_closed = true,
         closed_at = greatest(opened_at, (((opened_at at time zone 'Africa/Cairo') - interval '5 hours')::date + 1 + time '05:00') at time zone 'Africa/Cairo')
   where closed_at is null
     and ((opened_at at time zone 'Africa/Cairo') - interval '5 hours')::date < ((now() at time zone 'Africa/Cairo') - interval '5 hours')::date
$$;
create or replace function public._shift_open(p_auto boolean) returns bigint
language plpgsql security definer set search_path = public as $$
declare r bigint;
begin
  perform _shift_close_stale();
  insert into wh_shifts(opened_by, auto_opened) values (auth.uid(), p_auto) on conflict do nothing returning id into r;
  if r is null then select id into r from wh_shifts where closed_at is null; end if;
  return r;
end $$;
create or replace function public.wh_shift_open() returns bigint
language plpgsql security definer set search_path = public as $$
begin perform require_role('warehouse','manager'); return _shift_open(false); end $$;
create or replace function public.wh_shift_close(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_role('warehouse','manager');
  update wh_shifts set closed_at = now(), closed_by = auth.uid() where id = p_id and closed_at is null;
  if not found then raise exception 'الشفت ده مقفول أصلًا'; end if;
end $$;
-- اتقفل بالغلط: آخر شفت بس، ولو نفس يوم الشغل ومفيش شفت جديد اتفتح بعده
create or replace function public.wh_shift_reopen(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_role('warehouse','manager');
  if exists (select 1 from wh_shifts where id > p_id) then raise exception 'فيه شفت جديد اتفتح بعده'; end if;
  update wh_shifts set closed_at = null, closed_by = null, auto_closed = false where id = p_id and closed_at is not null
     and ((opened_at at time zone 'Africa/Cairo') - interval '5 hours')::date = ((now() at time zone 'Africa/Cairo') - interval '5 hours')::date;
  if not found then raise exception 'الشفت ده قديم، مينفعش يتفتح تاني'; end if;
end $$;

create or replace function public.invoice_set_shift() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.source = 'warehouse' and new.shift_id is null then
    perform _shift_close_stale();
    select id into new.shift_id from wh_shifts where closed_at is null;
    if new.shift_id is null then
      select id into new.shift_id from wh_shifts where id = (select max(id) from wh_shifts) and not auto_closed and closed_at > now() - interval '4 hours';
    end if;
    if new.shift_id is null then new.shift_id := _shift_open(true); end if;
  end if;
  return new;
end $$;
create or replace trigger invoices_shift before insert on public.invoices for each row execute function public.invoice_set_shift();

revoke all on function public._shift_close_stale(), public._shift_open(boolean), public.invoice_set_shift() from public, anon, authenticated;
revoke all on function public.wh_shift_open(), public.wh_shift_close(bigint), public.wh_shift_reopen(bigint) from public, anon;
grant execute on function public.wh_shift_open(), public.wh_shift_close(bigint), public.wh_shift_reopen(bigint) to authenticated;
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'wh_shifts') then
    execute 'alter publication supabase_realtime add table public.wh_shifts';
  end if;
end $$;
