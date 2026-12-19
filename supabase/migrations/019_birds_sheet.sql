-- 019: أصناف الطيور بترتيب ورقة التوزيع + ورقة التوزيع (إدخال الأعداد مرة واحدة) + إضافة صنف طيور
-- لازم يتشغل بعد 018

alter table public.products add column if not exists sort_order int;

-- تحميل الصبح ممكن يتصحح بالسالب (من ورقة التوزيع بس)، باقي الحركات موجبة
alter table public.driver_moves drop constraint if exists driver_moves_qty_check;
alter table public.driver_moves drop constraint if exists driver_moves_qty_ok;
alter table public.driver_moves add constraint driver_moves_qty_ok check (qty <> 0 and (kind = 'load' or qty > 0));

-- الأصناف بالترتيب: لو موجودة بالاسم (مع تجاهل الهمزات/التاء المربوطة) بتتعلم طيور وتاخد ترتيبها، ولو مش موجودة بتتضاف
do $$
declare names text[] := array['أبيض','ساسو','جميزة لحم','جميزة هجين','هجين عالى','بلدى هجين','برابر','وشة','ديوك','فرنساوي',
  'بيور يوم','بيور متحضن','بغال يوم','بغال متحضن','مسكوفى يوم','مسكوفى متحضن','مسكوفى ذكور','بط بلنشار','رومى ابيض مستورد','رومى اسمر','وز اوروبي','سمان متحضن'];
  i int; pid int;
begin
  for i in 1 .. array_length(names, 1) loop
    select id into pid from public.products where public.norm_name(name) = public.norm_name(names[i])
      order by (kind = 'طيور') desc, id limit 1;
    if pid is null then
      insert into public.products(name, kind, unit, sort_order) values (names[i], 'طيور', 'طائر', i);
    else
      update public.products set kind = 'طيور', sort_order = i where id = pid;
    end if;
  end loop;
end $$;

-- ورقة التوزيع: بتحدد إجمالي التحميل لكل مندوب/صنف، والفرق بيتسجل حركة تحميل (موجب أو سالب)
create or replace function public.set_driver_loads(p_date date, p jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare x jsonb; drv int; pr int; want numeric; cur numeric; n int := 0;
begin
  perform require_role('manager','accountant');
  if is_month_closed(p_date) then raise exception 'الشهر ده مقفول'; end if;
  for x in select * from jsonb_array_elements(p) loop
    drv := (x->>'driver_id')::int; pr := (x->>'product_id')::int; want := coalesce(nullif(x->>'qty', '')::numeric, 0);
    if want < 0 then raise exception 'العدد مينفعش يبقى بالسالب'; end if;
    if not exists(select 1 from products where id = pr and kind = 'طيور') then raise exception 'صنف مش من الطيور'; end if;
    select coalesce(sum(qty), 0) into cur from driver_moves where biz_date = p_date and driver_id = drv and product_id = pr and kind = 'load' and status = 'posted';
    if want <> cur then
      if driver_day_closed(p_date, drv) then raise exception 'يوم المندوب % اتقفل. افتحه الأول', (select name from people where id = drv); end if;
      insert into driver_moves(biz_date, driver_id, product_id, kind, qty, reason) values (p_date, drv, pr, 'load', want - cur, 'ورقة التوزيع');
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- إضافة صنف طيور جديد من شاشة التحميل (المحاسب/المدير) بيتحط في آخر الترتيب
create or replace function public.add_bird_product(p_name text) returns int
language plpgsql security definer set search_path = public as $$
declare nm text := trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')); pid int;
begin
  perform require_role('manager','accountant');
  if nm = '' then raise exception 'اكتب اسم الصنف'; end if;
  select id into pid from products where norm_name(name) = norm_name(nm) limit 1;
  if pid is not null then
    update products set kind = 'طيور', active = true, sort_order = coalesce(sort_order, (select coalesce(max(sort_order), 0) + 1 from products where kind = 'طيور')) where id = pid;
    return pid;
  end if;
  insert into products(name, kind, unit, sort_order) values (nm, 'طيور', 'طائر', (select coalesce(max(sort_order), 0) + 1 from products where kind = 'طيور')) returning id into pid;
  return pid;
end $$;

grant execute on function public.set_driver_loads(date, jsonb), public.add_bird_product(text) to authenticated;
