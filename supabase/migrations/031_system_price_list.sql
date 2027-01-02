-- 031: السيستم بقى المرجع الوحيد للأسعار (قرار المستخدم 14/12)
-- 1) بيانات ليستة البيع العامة على كل صنف (القسم الرئيسي/الفرعي/الوصف/يظهر في الليستة)
-- 2) مفتاح لوقف مزامنة شيت قائمة الأسعار (sync_sale_prices بتبقى ملهاش تأثير)
-- 3) public_price_list(): قراءة بس لأي حد (الموقع العام) = الاسم + القسم + الوصف + سعر البيع، من غير أي بيانات تانية
-- 4) سعر بيع الأدوية/المستلزمات يعدّله المدير بس؛ الطيور يفضل المحاسب يحطها كل يوم

alter table public.products add column if not exists pub_main text;
alter table public.products add column if not exists pub_sub text;
alter table public.products add column if not exists pub_desc text;
alter table public.products add column if not exists pub_show boolean not null default false;
alter table public.products add column if not exists pub_sort int;

create table if not exists public.app_settings (
  key text primary key,
  value jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
alter table public.app_settings enable row level security;
grant select, insert, update on public.app_settings to authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'app_settings' and policyname = 'r_settings') then
    create policy r_settings on public.app_settings for select to authenticated using (public.my_role() is not null);
    create policy w_settings_i on public.app_settings for insert to authenticated with check (public.has_role('manager'));
    create policy w_settings_u on public.app_settings for update to authenticated using (public.has_role('manager'));
  end if;
end $$;
insert into public.app_settings(key, value) values ('sheet_price_sync', 'true') on conflict do nothing;

-- سجل لأي تغيير في الإعدادات + منع المسح
drop trigger if exists app_settings_audit on public.app_settings;
create trigger app_settings_audit after insert or update on public.app_settings
for each row execute function public.audit_trigger();
drop trigger if exists app_settings_nodelete on public.app_settings;
create trigger app_settings_nodelete before delete on public.app_settings
for each row execute function public.no_delete();

-- سعر البيع: الأدوية والمستلزمات للمدير بس (الطيور: المدير والمحاسب زي ما هي)
create or replace function public.guard_sale_price() returns trigger
language plpgsql as $$
begin
  if new.sale_price is distinct from old.sale_price
     and current_user in ('authenticated','anon')
     and coalesce(new.kind, old.kind) <> 'طيور'
     and not public.has_role('manager') then
    raise exception 'سعر بيع الأدوية والمستلزمات بيحدده المدير بس';
  end if;
  if (new.pub_show, new.pub_main, new.pub_sub, new.pub_desc, new.pub_sort)
       is distinct from (old.pub_show, old.pub_main, old.pub_sub, old.pub_desc, old.pub_sort)
     and current_user in ('authenticated','anon')
     and not public.has_role('manager') then
    raise exception 'ليستة البيع بيعدّلها المدير بس';
  end if;
  return new;
end $$;
drop trigger if exists products_guard_sale on public.products;
create trigger products_guard_sale before update on public.products
for each row execute function public.guard_sale_price();

-- المزامنة من الشيت: لو اتقفلت ملهاش أي تأثير (Apps Script ممكن يفضل شغال عادي)
create or replace function public.sheet_sync_on() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select value = 'true'::jsonb from app_settings where key = 'sheet_price_sync'), true)
$$;

do $$ begin
  if not exists (select 1 from pg_proc where proname = 'sync_sale_prices_sheet') then
    alter function public.sync_sale_prices(jsonb) rename to sync_sale_prices_sheet;
  end if;
end $$;
create or replace function public.sync_sale_prices(p_items jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.sheet_sync_on() then
    return jsonb_build_object('stopped', true, 'msg', 'المزامنة من الشيت موقوفة: السيستم هو المرجع');
  end if;
  return public.sync_sale_prices_sheet(p_items);
end $$;
revoke all on function public.sync_sale_prices(jsonb) from public, anon, authenticated;
revoke all on function public.sync_sale_prices_sheet(jsonb) from public, anon, authenticated;

-- الاستيراد الأخير من تاب Public: p_items = [{id, price, main, sub, desc, sort}] (المدير بس)
-- الأصناف اللي مش في الليستة بتتشال من الليستة (pub_show=false) من غير ما سعرها يتغير
create or replace function public.import_public_list(p_items jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare it jsonb; v numeric; n_show int := 0; n_price int := 0; ids int[] := '{}'; pr record;
begin
  perform public.require_role('manager');
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    select * into pr from products where id = (it->>'id')::int;
    continue when not found;
    ids := ids || pr.id;
    v := public.num_or_null(it->>'price');
    update products set pub_show = true,
           pub_main = nullif(trim(it->>'main'), ''), pub_sub = nullif(trim(it->>'sub'), ''),
           pub_desc = nullif(trim(it->>'desc'), ''), pub_sort = (it->>'sort')::int,
           sale_price = case when pr.kind <> 'طيور' and v > 0 then v else sale_price end
     where id = pr.id;
    n_show := n_show + 1;
    if pr.kind <> 'طيور' and v > 0 and v <> pr.sale_price then n_price := n_price + 1; end if;
  end loop;
  update products set pub_show = false where pub_show and not (id = any(ids));
  insert into audit_log(user_id, user_name, table_name, row_id, action, new_data)
  values (auth.uid(), (select full_name from profiles where id = auth.uid()), 'products', 'public_list', 'IMPORT_PUBLIC',
          jsonb_build_object('shown', n_show, 'price_changed', n_price));
  return jsonb_build_object('shown', n_show, 'price_changed', n_price);
end $$;
revoke all on function public.import_public_list(jsonb) from public, anon;
grant execute on function public.import_public_list(jsonb) to authenticated;

-- الموقع العام (ليستة البيع): قراءة بس، أعمدة محدودة
create or replace function public.public_price_list()
returns table(main text, sub text, name text, "desc" text, price numeric)
language sql stable security definer set search_path = public as $$
  select coalesce(pub_main, case kind when 'دواء' then 'أدوية بيطرية' when 'مستلزمات' then 'مستلزمات المزارع والعيادة' else 'أخرى' end),
         coalesce(pub_sub, company, ''), name, coalesce(pub_desc, ''), sale_price
    from products
   where active and pub_show and sale_price > 0
   order by pub_sort nulls last, id
$$;
revoke all on function public.public_price_list() from public;
grant execute on function public.public_price_list() to anon, authenticated;
