-- 040: أصناف مش طيور بتظهر في ورقة التوزيع والكشف جنب الكتاكيت (طلب المستخدم 15/12: «بديل النشارة»).
--   products.on_sheet = true ← الصنف يتحسب في تحميل المناديب (حمّل/باع/نافق/رجّع/الباقي) زي الطيور، من غير ما نوعه يتغير.
alter table public.products add column if not exists on_sheet boolean not null default false;
update public.products set on_sheet = true where name like 'بديل نشار%' and not on_sheet;

-- الدوال اللي كانت بتقبل الطيور بس: نفس الكود بالظبط، والشرط بقى «طيور أو on_sheet»
do $$
declare f text; d text;
begin
  foreach f in array array['public.driver_day(date)', 'public.add_driver_move(jsonb)', 'public.set_driver_loads(date,jsonb)', 'public.set_driver_sheet(date,integer,jsonb)'] loop
    d := pg_get_functiondef(f::regprocedure);
    d := replace(d, $q$and p.kind = 'طيور'$q$, $q$and (p.kind = 'طيور' or p.on_sheet)$q$);
    d := replace(d, $q$where id = pr and kind = 'طيور')$q$, $q$where id = pr and (kind = 'طيور' or on_sheet))$q$);
    execute d;
  end loop;
end $$;
