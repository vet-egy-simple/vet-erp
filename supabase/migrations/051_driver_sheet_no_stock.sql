-- 051: ورق المناديب (تحميل/راجع/نافق/تقفيل) بقى صوري: مبيحرّكش المخزن خالص.
-- المخزن بيتحرك من الفواتير بس. السبب: المندوب ساعات بيبيع صنف على إنه صنف تاني،
-- فتسوية كل صنف لوحده كانت بتبوّظ الأرصدة. (قرار المستخدم 20/12)

create or replace function public.close_driver_day(p_date date, p_driver integer, p_notes text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare s jsonb;
begin
  perform require_role('manager','accountant');
  if is_month_closed(p_date) then raise exception 'الشهر ده مقفول'; end if;
  if driver_day_closed(p_date, p_driver) then raise exception 'اليوم ده اتقفل قبل كده'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('product_id', product_id, 'load', loaded, 'sold', sold, 'dead', dead, 'ret', ret, 'short', remaining)), '[]') into s
    from driver_day(p_date) where driver_id = p_driver;
  if s = '[]'::jsonb then raise exception 'مفيش حركة للمندوب ده اليوم ده'; end if;
  insert into driver_closes(biz_date, driver_id, summary, notes) values (p_date, p_driver, s, nullif(p_notes, ''));
  return s;
end $$;

create or replace function public.reopen_driver_day(p_date date, p_driver integer, p_reason text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare c driver_closes;
begin
  perform require_role('manager','accountant');
  if coalesce(trim(p_reason), '') = '' then raise exception 'اكتب السبب'; end if;
  if is_month_closed(p_date) then raise exception 'الشهر ده مقفول'; end if;
  select * into c from driver_closes where biz_date = p_date and driver_id = p_driver and status = 'closed' for update;
  if c.id is null then raise exception 'اليوم ده مش مقفول'; end if;
  update driver_closes set status = 'reopened', reopened_by = auth.uid(), reopened_at = now(), reopen_reason = p_reason where id = c.id;
end $$;

create or replace function public.add_driver_move(p jsonb)
returns bigint language plpgsql security definer set search_path to 'public' as $$
declare d date := coalesce((p->>'biz_date')::date, cairo_today()); drv int := (p->>'driver_id')::int; pr int := (p->>'product_id')::int;
  k text := p->>'kind'; n numeric := (p->>'qty')::numeric; rid bigint;
begin
  perform require_role('manager','accountant');
  if is_month_closed(d) then raise exception 'الشهر ده مقفول'; end if;
  if driver_day_closed(d, drv) then raise exception 'يوم المندوب ده اتقفل. افتحه الأول من «فتح التقفيل»'; end if;
  if n is null or n <= 0 then raise exception 'اكتب العدد'; end if;
  if not exists(select 1 from products where id = pr and (kind = 'طيور' or on_sheet)) then raise exception 'الصنف لازم يكون من الطيور/الكتاكيت'; end if;
  insert into driver_moves(biz_date, driver_id, product_id, kind, qty, customer_id, reason)
  values (d, drv, pr, k, n, nullif(p->>'customer_id', '')::int, nullif(p->>'reason', '')) returning id into rid;
  return rid;
end $$;

create or replace function public.set_driver_sheet(p_date date, p_driver integer, p jsonb)
returns integer language plpgsql security definer set search_path to 'public' as $$
declare x jsonb; pr int; k text; want numeric; cur numeric; n int := 0;
begin
  perform require_role('manager','accountant');
  if is_month_closed(p_date) then raise exception 'الشهر ده مقفول'; end if;
  if driver_day_closed(p_date, p_driver) then raise exception 'يوم المندوب ده اتقفل. افتحه الأول'; end if;
  for x in select * from jsonb_array_elements(p) loop
    pr := (x->>'product_id')::int;
    if not exists(select 1 from products where id = pr and (kind = 'طيور' or on_sheet)) then raise exception 'صنف مش من الطيور'; end if;
    foreach k in array array['dead','return'] loop
      want := coalesce(nullif(x->>(case k when 'dead' then 'dead' else 'ret' end), '')::numeric, 0);
      if want < 0 then raise exception 'العدد مينفعش يبقى بالسالب'; end if;
      select coalesce(sum(qty), 0) into cur from driver_moves where biz_date = p_date and driver_id = p_driver and product_id = pr and kind = k and status = 'posted';
      if want <> cur then
        insert into driver_moves(biz_date, driver_id, product_id, kind, qty, reason) values (p_date, p_driver, pr, k, want - cur, 'ورقة المندوب');
        n := n + 1;
      end if;
    end loop;
  end loop;
  return n;
end $$;

create or replace function public.cancel_driver_move(p_id bigint, p_reason text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare r driver_moves;
begin
  perform require_role('manager','accountant');
  select * into r from driver_moves where id = p_id for update;
  if r.id is null or r.status <> 'posted' then raise exception 'الحركة مش موجودة أو اتلغت'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'اكتب السبب'; end if;
  if is_month_closed(r.biz_date) then raise exception 'الشهر ده مقفول'; end if;
  if driver_day_closed(r.biz_date, r.driver_id) then raise exception 'يوم المندوب ده اتقفل. افتحه الأول'; end if;
  update driver_moves set status = 'cancelled', cancel_reason = p_reason, cancelled_by = auth.uid(), cancelled_at = now() where id = p_id;
end $$;

-- شيل كل حركات المخزن اللي اتعملت من ورق المناديب (تسويات التقفيل وفتحه والنافق)، مع نسخة احتياطية
create table if not exists backup_20261220_driver_stock_moves as
  select * from stock_moves where
    (ref_type = 'adjust' and (note like '%مع المندوب % (تقفيل يوم%' or note like 'نافق مع المندوب %'))
    or (ref_type = 'cancel' and (note like 'فتح تقفيل المندوب %' or note like 'إلغاء نافق:%'));
alter table backup_20261220_driver_stock_moves enable row level security;
update driver_moves set stock_move_id = null where stock_move_id in (select id from backup_20261220_driver_stock_moves);
alter table stock_moves disable trigger stock_moves_nodelete;
delete from stock_moves where id in (select id from backup_20261220_driver_stock_moves);
alter table stock_moves enable trigger stock_moves_nodelete;
