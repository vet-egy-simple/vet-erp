-- 052: «تقفيل اليوم» للطيور (صوري، مبيحرّكش المخزن). قرار المستخدم 20/12.
-- بايت = بيدخله بإيده. شراء = كل فواتير الشراء. بيع = كل فواتير البيع. راجع/نافق = ورق المناديب.
-- عجز = بايت + شراء − بيع − راجع − نافق، لكل صنف ولكل مجموعة (الأصناف اللي بتتحسب على بعض).

alter table products add column if not exists sheet_group text;
update products set sheet_group = 'ساسو والجميزة' where id in (622, 623, 624, 625);
update products set sheet_group = 'برابر ووشة وديوك' where id in (627, 628, 629);
update products set sheet_group = 'البط' where id in (630, 631, 632, 633, 634, 635, 636, 637, 638);

create table if not exists day_carry (
  biz_date date not null, product_id int not null references products(id), qty numeric not null default 0,
  updated_by uuid default auth.uid(), updated_at timestamptz default now(), primary key (biz_date, product_id));
alter table day_carry enable row level security;
drop policy if exists day_carry_read on day_carry;
create policy day_carry_read on day_carry for select using (has_role('manager','accountant','reviewer'));

create table if not exists day_closes (
  id bigserial primary key, biz_date date not null, summary jsonb not null, notes text, status text not null default 'closed',
  closed_by uuid default auth.uid(), closed_at timestamptz default now(),
  reopened_by uuid, reopened_at timestamptz, reopen_reason text);
alter table day_closes enable row level security;
drop policy if exists day_closes_read on day_closes;
create policy day_closes_read on day_closes for select using (has_role('manager','accountant','reviewer'));

create or replace function public.day_summary(d date)
returns table(product_id int, grp text, carry numeric, bought numeric, sold numeric, ret numeric, dead numeric, short numeric)
language sql stable security definer set search_path to 'public' as $$
  with pr as (select id, sheet_group from products where (kind = 'طيور' or on_sheet) and active is not false),
  c as (select product_id, qty from day_carry where biz_date = d),
  b as (select l.product_id, sum(case when p.is_return then -l.qty else l.qty end) q from purchases p join purchase_lines l on l.purchase_id = p.id
        where p.purchase_date = d and p.status <> 'cancelled' group by 1),
  s as (select l.product_id, sum(l.qty) q from invoices i join invoice_lines l on l.invoice_id = i.id and l.active
        where i.biz_date = d and i.status <> 'cancelled' group by 1),
  m as (select product_id, sum(case when kind = 'return' then qty else 0 end) r, sum(case when kind = 'dead' then qty else 0 end) dd
        from driver_moves where biz_date = d and status = 'posted' group by 1)
  select pr.id, pr.sheet_group, coalesce(c.qty, 0), coalesce(b.q, 0), coalesce(s.q, 0), coalesce(m.r, 0), coalesce(m.dd, 0),
    coalesce(c.qty, 0) + coalesce(b.q, 0) - coalesce(s.q, 0) - coalesce(m.r, 0) - coalesce(m.dd, 0)
  from pr left join c on c.product_id = pr.id left join b on b.product_id = pr.id left join s on s.product_id = pr.id left join m on m.product_id = pr.id
  where has_role('manager','accountant','reviewer');
$$;

create or replace function public.day_closed(d date) returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists(select 1 from day_closes where biz_date = d and status = 'closed');
$$;

create or replace function public.set_day_carry(p_date date, p jsonb)
returns int language plpgsql security definer set search_path to 'public' as $$
declare x jsonb; n int := 0;
begin
  perform require_role('manager','accountant');
  if day_closed(p_date) then raise exception 'اليوم ده اتقفل. افتحه الأول'; end if;
  for x in select * from jsonb_array_elements(p) loop
    if coalesce((x->>'qty')::numeric, 0) < 0 then raise exception 'مفيش أعداد بالسالب'; end if;
    insert into day_carry(biz_date, product_id, qty) values (p_date, (x->>'product_id')::int, coalesce((x->>'qty')::numeric, 0))
      on conflict (biz_date, product_id) do update set qty = excluded.qty, updated_by = auth.uid(), updated_at = now();
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.close_day(p_date date, p_notes text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare s jsonb;
begin
  perform require_role('manager','accountant');
  if day_closed(p_date) then raise exception 'اليوم ده اتقفل قبل كده'; end if;
  select coalesce(jsonb_agg(to_jsonb(x)), '[]') into s from day_summary(p_date) x;
  insert into day_closes(biz_date, summary, notes) values (p_date, s, nullif(p_notes, ''));
  return s;
end $$;

create or replace function public.reopen_day(p_date date, p_reason text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  perform require_role('manager','accountant');
  if coalesce(trim(p_reason), '') = '' then raise exception 'اكتب السبب'; end if;
  update day_closes set status = 'reopened', reopened_by = auth.uid(), reopened_at = now(), reopen_reason = p_reason
    where biz_date = p_date and status = 'closed';
  if not found then raise exception 'اليوم ده مش مقفول'; end if;
end $$;

create or replace function public.set_sheet_group(p_id int, p_group text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  perform require_role('manager');
  update products set sheet_group = nullif(trim(p_group), '') where id = p_id;
end $$;

revoke execute on function public.day_summary(date), public.set_day_carry(date, jsonb), public.close_day(date, text), public.reopen_day(date, text), public.set_sheet_group(int, text) from anon;
