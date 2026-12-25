-- 057: ورقة التوزيع = ورقة المخزن الرئيسية (زي «مجمل حركة البيع والشراء» القديمة). قرار المستخدم 21/12.
-- فوق: الوارد بيتكتب بالإيد (اسم المورد/المزرعة + عدد كل نوع)، مش مربوط بفواتير الشراء.
-- تحت: تحميل المناديب (driver_moves زي ما هو). المتبقي = الوارد − التحميل. الورقة تتقفل وتتفتح بسبب.
create table if not exists main_sheet (
  biz_date date primary key,
  inputs jsonb not null default '[]',          -- [{label, q: {product_id: qty}}]
  status text not null default 'open',          -- open / closed
  closed_by uuid, closed_at timestamptz, close_notes text,
  updated_by uuid default auth.uid(), updated_at timestamptz default now());
create table if not exists main_sheet_log (
  id bigserial primary key, biz_date date not null, action text not null, old_inputs jsonb, new_inputs jsonb, reason text,
  by_user uuid default auth.uid(), at timestamptz default now());
alter table main_sheet enable row level security;
alter table main_sheet_log enable row level security;
drop policy if exists main_sheet_read on main_sheet;
create policy main_sheet_read on main_sheet for select using (has_role('manager','accountant','reviewer'));
drop policy if exists main_sheet_log_read on main_sheet_log;
create policy main_sheet_log_read on main_sheet_log for select using (has_role('manager','accountant','reviewer'));

create or replace function public.set_main_sheet_inputs(p_date date, p jsonb)
returns void language plpgsql security definer set search_path to 'public' as $$
declare o main_sheet;
begin
  perform require_role('manager','accountant');
  if is_month_closed(p_date) then raise exception 'الشهر ده مقفول'; end if;
  if jsonb_typeof(p) <> 'array' then raise exception 'بيانات غلط'; end if;
  if exists(select 1 from jsonb_array_elements(p) x, jsonb_each_text(coalesce(x->'q', '{}')) v where v.value::numeric < 0) then raise exception 'مفيش أعداد بالسالب'; end if;
  select * into o from main_sheet where biz_date = p_date for update;
  if o.status = 'closed' then raise exception 'ورقة اليوم ده اتقفلت. افتحها الأول'; end if;
  insert into main_sheet(biz_date, inputs) values (p_date, p)
    on conflict (biz_date) do update set inputs = excluded.inputs, updated_by = auth.uid(), updated_at = now();
  insert into main_sheet_log(biz_date, action, old_inputs, new_inputs) values (p_date, 'edit', o.inputs, p);
end $$;

create or replace function public.close_main_sheet(p_date date, p_notes text default null)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  perform require_role('manager','accountant');
  insert into main_sheet(biz_date) values (p_date) on conflict (biz_date) do nothing;
  update main_sheet set status = 'closed', closed_by = auth.uid(), closed_at = now(), close_notes = nullif(p_notes, '')
    where biz_date = p_date and status <> 'closed';
  if not found then raise exception 'الورقة مقفولة قبل كده'; end if;
  insert into main_sheet_log(biz_date, action, reason) values (p_date, 'close', nullif(p_notes, ''));
end $$;

create or replace function public.reopen_main_sheet(p_date date, p_reason text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  perform require_role('manager','accountant');
  if coalesce(trim(p_reason), '') = '' then raise exception 'اكتب السبب'; end if;
  update main_sheet set status = 'open' where biz_date = p_date and status = 'closed';
  if not found then raise exception 'الورقة مش مقفولة'; end if;
  insert into main_sheet_log(biz_date, action, reason) values (p_date, 'reopen', p_reason);
end $$;

revoke all on function public.set_main_sheet_inputs(date, jsonb), public.close_main_sheet(date, text), public.reopen_main_sheet(date, text) from public, anon;
grant execute on function public.set_main_sheet_inputs(date, jsonb), public.close_main_sheet(date, text), public.reopen_main_sheet(date, text) to authenticated;
