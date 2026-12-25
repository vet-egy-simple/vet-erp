-- 008: بيانات الموظفين الحقيقية + بنود المصروفات النهائية
-- مفيش مسح: الأسماء التجريبية القديمة بتتوقف (active = false) وتفضل في السجل.
-- يتشغل بعد 007.

-- ---------- الموظفين والسواقين ----------
with staff(kind, name, phone) as (values
  ('accountant', 'عمر احمد',        '01021369362'),
  ('accountant', 'ابراهيم رزق',     '01023778061'),
  ('accountant', 'يوسف',            '01068996659'),
  ('employee',   'محمد احمد',       '01090816981'),   -- أمين المخزن
  ('employee',   'محمد هانى',       null),            -- مسؤول كتابة السواق على الطلبيات
  ('employee',   'ابرهيم ابو سيف',  null),            -- قسم المتابعة
  ('employee',   'د فاطمه محمد',    null),            -- قسم المتابعة
  ('driver', 'فوزى عبدالعزيز', null), ('driver', 'محمد ناصر', null), ('driver', 'سالم عبدالمعطي', null),
  ('driver', 'احمد عزت', null), ('driver', 'احمد المصري', null), ('driver', 'اسلام احمد', null),
  ('driver', 'حمدى احمد', null), ('driver', 'محمود فتحى', null), ('driver', 'محمود رجب', null),
  ('driver', 'محمد مدحت', null), ('driver', 'محمد عبودة', null), ('driver', 'باسم نجيب', null),
  ('driver', 'محمد فتحى', null)
),
off as (
  -- وقف أي اسم مش في القايمة (التجريبي)
  update public.people p set active = false
   where p.kind in ('accountant','employee','driver') and p.active
     and not exists (select 1 from staff s where s.kind = p.kind and s.name = p.name)
  returning p.id
),
upd as (
  update public.people p set active = true, phone = coalesce(s.phone, p.phone)
    from staff s where s.kind = p.kind and s.name = p.name
  returning p.id
)
insert into public.people(kind, name, phone)
select s.kind, s.name, s.phone from staff s
 where not exists (select 1 from public.people p where p.kind = s.kind and p.name = s.name);

-- ---------- بنود المصروفات ----------
with items(name, needs_vehicle) as (values
  ('صيانة', true), ('دخان', false), ('جاز', true), ('كارتة', true), ('خصم', false), ('نثريات', false),
  ('زيت', true), ('مصاريف مخزن', false), ('مصاريف مكتب', false), ('مصاريف تسويقية', false),
  ('مخالفات اجبارية', true), ('مصاريف المناديب', false), ('نوافق', false), ('عجوزات', false),
  ('علف الرومى', false), ('مصاريف الرواجع', false), ('ترخيص و رسوم اخرى', true), ('ايجارات', false)
),
off as (
  update public.expense_items e set active = false
   where e.active and not exists (select 1 from items i where i.name = e.name)
  returning e.id
)
insert into public.expense_items(name, needs_vehicle)
select name, needs_vehicle from items
on conflict (name) do update set active = true, needs_vehicle = excluded.needs_vehicle;
