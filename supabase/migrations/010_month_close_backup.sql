-- 010: التصفية الشهرية وقفل الشهر + قواعد توزيع الأرباح + مفتاح النسخ الاحتياطي لدرايف
-- يتشغل بعد 009. كل الجداول دي للمدير بس.

-- ---------- قواعد توزيع الأرباح (المدير بيكتبها من البرنامج) ----------
create table if not exists public.profit_rules (
  id serial primary key,
  name text not null,                 -- اسم البند أو الشريك
  pct numeric(6,3) not null default 0 check (pct >= 0 and pct <= 100),  -- نسبة من صافي الربح
  is_remainder boolean not null default false,   -- بياخد نصيب من الباقي بالتساوي مع غيره
  sort int not null default 0,
  active boolean not null default true
);

-- ---------- التصفية الشهرية (المكتبة) ----------
create table if not exists public.month_closes (
  id serial primary key,
  month date not null unique,          -- أول يوم في الشهر
  status text not null default 'closed' check (status in ('closed','reopened')),
  data jsonb not null,                 -- صورة كاملة من أرقام الشهر وقت القفل
  notes text,
  closed_by uuid default auth.uid(),
  closed_at timestamptz not null default now(),
  reopened_by uuid,
  reopened_at timestamptz,
  reopen_reason text
);

-- ---------- إعدادات سرية (مفيش صلاحية قراية لأي يوزر؛ السيرفر بس) ----------
create table if not exists public.app_secrets (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['profit_rules','month_closes'] loop
    execute format('drop trigger if exists %I_audit on public.%I', t, t);
    execute format('drop trigger if exists %I_nodelete on public.%I', t, t);
    execute format('create trigger %I_audit after insert or update on public.%I for each row execute function public.audit_trigger()', t, t);
    execute format('create trigger %I_nodelete before delete on public.%I for each row execute function public.no_delete()', t, t);
  end loop;
end $$;
alter table public.profit_rules enable row level security;
alter table public.month_closes enable row level security;
alter table public.app_secrets  enable row level security;   -- من غير policies = محدش يقراها غير السيرفر
grant select, insert, update on public.profit_rules, public.month_closes to authenticated;
grant usage on all sequences in schema public to authenticated;
drop policy if exists r_pr2 on public.profit_rules;
drop policy if exists w_pr2 on public.profit_rules;
drop policy if exists u_pr2 on public.profit_rules;
create policy r_pr2 on public.profit_rules for select to authenticated using (public.has_role('manager'));
create policy w_pr2 on public.profit_rules for insert to authenticated with check (public.has_role('manager'));
create policy u_pr2 on public.profit_rules for update to authenticated using (public.has_role('manager'));
drop policy if exists r_mc on public.month_closes;
create policy r_mc on public.month_closes for select to authenticated using (public.has_role('manager'));
-- القفل وإعادة الفتح بالدوال بس

-- ---------- قفل الشهر: ممنوع أي حركة جديدة أو إلغاء بتاريخ في شهر مقفول ----------
create or replace function public.is_month_closed(d date) returns boolean
language sql stable security definer set search_path = public as $$
  select d is not null and exists (select 1 from month_closes where month = date_trunc('month', d)::date and status = 'closed')
$$;

create or replace function public.guard_closed_month() returns trigger
language plpgsql security definer set search_path = public as $$
declare col text := tg_argv[0]; nd date; od date;
begin
  -- في الفواتير: تأكيد الاستلام وما شابه مسموح؛ الممنوع تغيير الحالة (اعتماد/إلغاء)
  if tg_table_name = 'invoices' and tg_op = 'UPDATE' and (to_jsonb(new) ->> 'status') = (to_jsonb(old) ->> 'status') then return new; end if;
  nd := (to_jsonb(new) ->> col)::date;
  if tg_op = 'UPDATE' then od := (to_jsonb(old) ->> col)::date; end if;
  if is_month_closed(nd) or is_month_closed(od) then
    raise exception 'شهر % مقفول. المدير لازم يفتحه الأول من «التصفية الشهرية»', to_char(coalesce(od, nd), 'MM/YYYY');
  end if;
  return new;
end $$;

do $$
declare r record;
begin
  for r in select * from (values ('invoices','biz_date'), ('customer_payments','pay_date'), ('supplier_payments','pay_date'),
      ('expenses','exp_date'), ('purchases','purchase_date'), ('cash_vouchers','v_date'), ('account_transfers','t_date')) v(t, c) loop
    execute format('drop trigger if exists %I_closed on public.%I', r.t, r.t);
    execute format('create trigger %I_closed before insert or update on public.%I for each row execute function public.guard_closed_month(%L)', r.t, r.t, r.c);
  end loop;
end $$;

create or replace function public.close_month(p_month date, p_data jsonb, p_notes text) returns void
language plpgsql security definer set search_path = public as $$
declare m date := date_trunc('month', p_month)::date;
begin
  perform public.require_role('manager');
  if m >= date_trunc('month', cairo_today())::date then raise exception 'مينفعش تقفل الشهر الحالي قبل ما يخلص'; end if;
  insert into month_closes(month, data, notes) values (m, p_data, p_notes)
  on conflict (month) do update set status = 'closed', data = excluded.data, notes = excluded.notes,
     closed_by = auth.uid(), closed_at = now();
end $$;

create or replace function public.reopen_month(p_month date, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_role('manager');
  if coalesce(trim(p_reason),'') = '' then raise exception 'لازم تكتب سبب إعادة الفتح'; end if;
  update month_closes set status = 'reopened', reopened_by = auth.uid(), reopened_at = now(), reopen_reason = trim(p_reason)
   where month = date_trunc('month', p_month)::date and status = 'closed';
  if not found then raise exception 'الشهر ده مش مقفول'; end if;
end $$;

-- ---------- مفتاح النسخ الاحتياطي (البرنامج بيحفظ البصمة بس، مش المفتاح نفسه) ----------
create or replace function public.set_backup_key_hash(p_hash text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_role('manager');
  if length(coalesce(p_hash,'')) <> 64 then raise exception 'بصمة غير صحيحة'; end if;
  insert into app_secrets(key, value) values ('backup_key_sha256', lower(p_hash))
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;
create or replace function public.backup_key_set_at() returns timestamptz
language sql stable security definer set search_path = public as $$
  select case when public.has_role('manager') then (select updated_at from app_secrets where key = 'backup_key_sha256') end
$$;

grant execute on all functions in schema public to authenticated;
