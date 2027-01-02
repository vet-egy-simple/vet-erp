-- 018: تحميل الكتاكيت/الطيور على المناديب كل يوم + الباقي مع كل مندوب + تقفيل اليوم بالعجز
-- الباقي = حمّل − باع (فواتير اليوم غير الملغية باسمه) − نافق − رجّع
-- المخزون: التحميل والرجوع مش بيحركوا المخزون (البيع بيخصم وقت الاعتماد).
--          النافق بيخصم من المخزون وقت تسجيله، والعجز بيتخصم وقت التقفيل.

create table if not exists public.driver_moves (
  id bigserial primary key,
  biz_date date not null default public.cairo_today(),
  driver_id int not null references public.people(id),
  product_id int not null references public.products(id),
  kind text not null check (kind in ('load','dead','return')),
  qty numeric(12,3) not null check (qty > 0),
  customer_id int references public.customers(id),
  reason text,
  status text not null default 'posted' check (status in ('posted','cancelled')),
  stock_move_id bigint,
  cancel_reason text, cancelled_by uuid, cancelled_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists driver_moves_day on public.driver_moves(biz_date, driver_id);

create table if not exists public.driver_closes (
  id bigserial primary key,
  biz_date date not null,
  driver_id int not null references public.people(id),
  summary jsonb not null,            -- [{product_id, load, sold, dead, ret, short}]
  notes text,
  status text not null default 'closed' check (status in ('closed','reopened')),
  closed_by uuid default auth.uid(),
  closed_at timestamptz not null default now(),
  reopened_by uuid, reopened_at timestamptz, reopen_reason text
);
create index if not exists driver_closes_day on public.driver_closes(biz_date, driver_id);

do $$
declare t text;
begin
  foreach t in array array['driver_moves','driver_closes'] loop
    execute format('drop trigger if exists %I_audit on public.%I', t, t);
    execute format('drop trigger if exists %I_nodelete on public.%I', t, t);
    execute format('create trigger %I_audit after insert or update on public.%I for each row execute function public.audit_trigger()', t, t);
    execute format('create trigger %I_nodelete before delete on public.%I for each row execute function public.no_delete()', t, t);
  end loop;
end $$;
alter table public.driver_moves enable row level security;
alter table public.driver_closes enable row level security;
grant select on public.driver_moves, public.driver_closes to authenticated;
grant usage on all sequences in schema public to authenticated;
drop policy if exists r_dm on public.driver_moves;
create policy r_dm on public.driver_moves for select to authenticated using (public.has_role('manager','accountant','bookings','reviewer'));
drop policy if exists r_dc on public.driver_closes;
create policy r_dc on public.driver_closes for select to authenticated using (public.has_role('manager','accountant','bookings','reviewer'));
-- الكتابة بالدوال بس

create or replace function public.driver_day_closed(d date, drv int) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from driver_closes where biz_date = d and driver_id = drv and status = 'closed');
$$;

-- الحسبة: لكل مندوب ولكل صنف طيور في يوم
create or replace function public.driver_day(d date) returns table(driver_id int, product_id int, loaded numeric, sold numeric, dead numeric, ret numeric, remaining numeric, closed boolean)
language sql stable security definer set search_path = public as $$
  with m as (
    select dm.driver_id, dm.product_id,
      sum(case when kind = 'load' then qty else 0 end) l, sum(case when kind = 'dead' then qty else 0 end) dd, sum(case when kind = 'return' then qty else 0 end) r
    from driver_moves dm where dm.biz_date = d and dm.status = 'posted' group by 1, 2),
  s as (
    select i.driver_id, l.product_id, sum(l.qty) s
    from invoices i join invoice_lines l on l.invoice_id = i.id and l.active
    join products p on p.id = l.product_id and p.kind = 'طيور'
    where i.biz_date = d and i.status <> 'cancelled' and i.driver_id is not null group by 1, 2)
  select coalesce(m.driver_id, s.driver_id), coalesce(m.product_id, s.product_id),
    coalesce(m.l, 0), coalesce(s.s, 0), coalesce(m.dd, 0), coalesce(m.r, 0),
    coalesce(m.l, 0) - coalesce(s.s, 0) - coalesce(m.dd, 0) - coalesce(m.r, 0),
    public.driver_day_closed(d, coalesce(m.driver_id, s.driver_id))
  from m full join s on s.driver_id = m.driver_id and s.product_id = m.product_id
  where public.has_role('manager','accountant','bookings','reviewer');
$$;
grant execute on function public.driver_day(date) to authenticated;

create or replace function public.add_driver_move(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare d date := coalesce((p->>'biz_date')::date, cairo_today()); drv int := (p->>'driver_id')::int; pr int := (p->>'product_id')::int;
  k text := p->>'kind'; n numeric := (p->>'qty')::numeric; sid bigint; rid bigint;
begin
  perform require_role('manager','accountant');
  if is_month_closed(d) then raise exception 'الشهر ده مقفول'; end if;
  if driver_day_closed(d, drv) then raise exception 'يوم المندوب ده اتقفل. افتحه الأول من «فتح التقفيل»'; end if;
  if n is null or n <= 0 then raise exception 'اكتب العدد'; end if;
  if not exists(select 1 from products where id = pr and kind = 'طيور') then raise exception 'الصنف لازم يكون من الطيور/الكتاكيت'; end if;
  if k = 'dead' then
    insert into stock_moves(product_id, warehouse_id, qty, ref_type, move_date, note)
    values (pr, 1, -n, 'adjust', d, 'نافق مع المندوب ' || coalesce((select name from people where id = drv), '') || coalesce(' — ' || nullif(p->>'reason', ''), '')) returning id into sid;
  end if;
  insert into driver_moves(biz_date, driver_id, product_id, kind, qty, customer_id, reason, stock_move_id)
  values (d, drv, pr, k, n, nullif(p->>'customer_id', '')::int, nullif(p->>'reason', ''), sid) returning id into rid;
  return rid;
end $$;

create or replace function public.cancel_driver_move(p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare r driver_moves;
begin
  perform require_role('manager','accountant');
  select * into r from driver_moves where id = p_id for update;
  if r.id is null or r.status <> 'posted' then raise exception 'الحركة مش موجودة أو اتلغت'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'اكتب السبب'; end if;
  if is_month_closed(r.biz_date) then raise exception 'الشهر ده مقفول'; end if;
  if driver_day_closed(r.biz_date, r.driver_id) then raise exception 'يوم المندوب ده اتقفل. افتحه الأول'; end if;
  if r.stock_move_id is not null then
    insert into stock_moves(product_id, warehouse_id, qty, ref_type, ref_id, move_date, note)
    select product_id, warehouse_id, -qty, 'cancel', id, r.biz_date, 'إلغاء نافق: ' || p_reason from stock_moves where id = r.stock_move_id;
  end if;
  update driver_moves set status = 'cancelled', cancel_reason = p_reason, cancelled_by = auth.uid(), cancelled_at = now() where id = p_id;
end $$;

-- التقفيل: الباقي اللي مش راجع = عجز، بيتخصم من المخزون
create or replace function public.close_driver_day(p_date date, p_driver int, p_notes text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s jsonb; x record; nm text;
begin
  perform require_role('manager','accountant');
  if is_month_closed(p_date) then raise exception 'الشهر ده مقفول'; end if;
  if driver_day_closed(p_date, p_driver) then raise exception 'اليوم ده اتقفل قبل كده'; end if;
  select name into nm from people where id = p_driver;
  select coalesce(jsonb_agg(jsonb_build_object('product_id', product_id, 'load', loaded, 'sold', sold, 'dead', dead, 'ret', ret, 'short', remaining)), '[]') into s
    from driver_day(p_date) where driver_id = p_driver;
  if s = '[]'::jsonb then raise exception 'مفيش حركة للمندوب ده اليوم ده'; end if;
  for x in select product_id, remaining from driver_day(p_date) where driver_id = p_driver and remaining <> 0 loop
    insert into stock_moves(product_id, warehouse_id, qty, ref_type, move_date, note)
    values (x.product_id, 1, -x.remaining, 'adjust', p_date, case when x.remaining > 0 then 'عجز' else 'زيادة' end || ' مع المندوب ' || coalesce(nm, '') || ' (تقفيل يوم ' || p_date || ')');
  end loop;
  insert into driver_closes(biz_date, driver_id, summary, notes) values (p_date, p_driver, s, nullif(p_notes, ''));
  return s;
end $$;

create or replace function public.reopen_driver_day(p_date date, p_driver int, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare c driver_closes; x jsonb; nm text;
begin
  perform require_role('manager','accountant');
  if coalesce(trim(p_reason), '') = '' then raise exception 'اكتب السبب'; end if;
  if is_month_closed(p_date) then raise exception 'الشهر ده مقفول'; end if;
  select * into c from driver_closes where biz_date = p_date and driver_id = p_driver and status = 'closed' for update;
  if c.id is null then raise exception 'اليوم ده مش مقفول'; end if;
  select name into nm from people where id = p_driver;
  for x in select * from jsonb_array_elements(c.summary) loop
    if (x->>'short')::numeric <> 0 then
      insert into stock_moves(product_id, warehouse_id, qty, ref_type, move_date, note)
      values ((x->>'product_id')::int, 1, (x->>'short')::numeric, 'cancel', p_date, 'فتح تقفيل المندوب ' || coalesce(nm, '') || ': ' || p_reason);
    end if;
  end loop;
  update driver_closes set status = 'reopened', reopened_by = auth.uid(), reopened_at = now(), reopen_reason = p_reason where id = c.id;
end $$;

grant execute on function public.add_driver_move(jsonb), public.cancel_driver_move(bigint, text), public.close_driver_day(date, int, text),
  public.reopen_driver_day(date, int, text), public.driver_day_closed(date, int) to authenticated;
