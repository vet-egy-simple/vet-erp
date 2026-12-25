-- 013: شيت «قائمة الأسعار» (تاب Master) هو مصدر أسماء الأصناف وأسعار البيع — اتجاه واحد: الشيت ← البرنامج.
--   • أي صنف في الشيت مش موجود في البرنامج بيتضاف بنفس الاسم (عشان الأسماء تبقى واحدة على كل الأجهزة).
--   • أسعار البيع بتتحدث لو اتغيرت. الطيور/الكتاكيت سعرها مش بيتلمس (يومي من البرنامج).
--   • الربط بالاسم (بتجاهل الهمزات والتاء المربوطة والياء والمسافات).
--   • + شاشة الجرد الافتتاحي (set_opening_stock).
-- آمن لو اتشغل أكتر من مرة. يتشغل بعد 012.

create table if not exists public.price_sync_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  total int not null default 0,
  updated int not null default 0,
  changes jsonb not null default '[]',     -- [{name, old, new}]
  unmatched jsonb not null default '[]'
);
alter table public.price_sync_log add column if not exists added int not null default 0;
alter table public.price_sync_log add column if not exists created jsonb not null default '[]';   -- أسماء اتضافت
alter table public.price_sync_log add column if not exists dups jsonb not null default '[]';      -- أسماء متكررة في الشيت
alter table public.price_sync_log add column if not exists inactive jsonb not null default '[]';  -- موجودة بس موقوفة
alter table public.price_sync_log enable row level security;
drop policy if exists r_psl on public.price_sync_log;
create policy r_psl on public.price_sync_log for select to authenticated using (public.has_role('manager','accountant'));

create or replace function public.norm_name(t text) returns text
language sql immutable as $$
  select lower(trim(regexp_replace(translate(coalesce(t,''), 'أإآىة', 'ااايه'), '\s+', ' ', 'g')))
$$;

create or replace function public.num_or_null(t text) returns numeric
language plpgsql immutable as $$
begin return nullif(regexp_replace(coalesce(t,''), '[^0-9.]', '', 'g'), '')::numeric;
exception when others then return null; end $$;

-- p_items = [{name, price, wholesale, company, cat}] ؛ بتتنادي من دالة السيرفر (service role) بس
drop function if exists public.sync_sale_prices(jsonb);
create function public.sync_sale_prices(p_items jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare it jsonb; pr record; v numeric; nm text; k text; n_total int := 0; n_up int := 0; n_add int := 0;
        ch jsonb := '[]'; cr jsonb := '[]'; dp jsonb := '[]'; ia jsonb := '[]'; seen text[] := '{}'; hit boolean;
begin
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    nm := regexp_replace(trim(coalesce(it->>'name','')), '\s+', ' ', 'g');
    continue when nm = '';
    if public.norm_name(nm) = any(seen) then dp := dp || to_jsonb(nm); continue; end if;
    seen := seen || public.norm_name(nm);
    n_total := n_total + 1;
    v := public.num_or_null(it->>'price');
    hit := false;
    for pr in select id, name, sale_price, kind, active from products where public.norm_name(name) = public.norm_name(nm) loop
      hit := true;
      if not pr.active then ia := ia || to_jsonb(pr.name); continue; end if;
      continue when pr.kind = 'طيور' or v is null or v <= 0;
      if pr.sale_price is distinct from v then
        update products set sale_price = v where id = pr.id;
        n_up := n_up + 1;
        ch := ch || jsonb_build_object('name', pr.name, 'old', pr.sale_price, 'new', v);
      end if;
    end loop;
    if not hit then
      k := coalesce(it->>'cat','');
      k := case when k ~ '(كتاكيت|طيور|كتكوت)' then 'طيور' when k ~ 'مستلزم' then 'مستلزمات'
                when k ~ '(دوا|ادوي|أدوي)' or k = '' then 'دواء' else 'أخرى' end;
      insert into products(name, company, kind, sale_price, wholesale_price)
      values (nm, nullif(trim(coalesce(it->>'company','')),''), k,
              coalesce(nullif(v, 0), 0), coalesce(public.num_or_null(it->>'wholesale'), 0));
      n_add := n_add + 1; cr := cr || to_jsonb(nm);
    end if;
  end loop;
  insert into price_sync_log(total, updated, changes, unmatched, added, created, dups, inactive)
  values (n_total, n_up, ch, '[]', n_add, cr, dp, ia);
  return jsonb_build_object('total', n_total, 'updated', n_up, 'added', n_add, 'dups', jsonb_array_length(dp), 'inactive', jsonb_array_length(ia));
end $$;
revoke all on function public.sync_sale_prices(jsonb) from public, anon, authenticated;

-- الجرد الافتتاحي: p_items = [{product_id, qty}] → الرصيد الافتتاحي لكل صنف يبقى = qty
-- (من غير مسح: بيتسجل فرق كحركة «رصيد أول» جديدة)
create or replace function public.set_opening_stock(p_items jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare it jsonb; cur numeric; q numeric; n int := 0; wh int;
begin
  perform public.require_role('manager','accountant');
  select min(id) into wh from warehouses;
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    q := (it->>'qty')::numeric;
    continue when q is null or q < 0;
    select coalesce(sum(qty), 0) into cur from stock_moves
     where product_id = (it->>'product_id')::int and warehouse_id = wh and ref_type = 'opening';
    if q <> cur then
      insert into stock_moves(product_id, warehouse_id, qty, ref_type)
      values ((it->>'product_id')::int, wh, q - cur, 'opening');
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke all on function public.set_opening_stock(jsonb) from public, anon;
grant execute on function public.set_opening_stock(jsonb) to authenticated;

create or replace view public.v_opening_stock with (security_invoker = true) as
select product_id, sum(qty) as qty from public.stock_moves where ref_type = 'opening' group by product_id;
grant select on public.v_opening_stock to authenticated;
