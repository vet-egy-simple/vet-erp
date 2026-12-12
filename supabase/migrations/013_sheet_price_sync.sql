-- 013: أسعار البيع بتتحدث تلقائي من شيت «قائمة الأسعار» (تاب Master، عمودين: الصنف + سعر البيع)
-- اتجاه واحد بس: الشيت ← البرنامج. الشيت نفسه مش بيتغير.
-- الربط باسم الصنف (بتجاهل الهمزات والتاء المربوطة والياء والمسافات). الطيور/الكتاكيت مش بتتلمس (سعرها يومي).
-- يتشغل مرة واحدة بعد 012.

create table if not exists public.price_sync_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  total int not null default 0,
  updated int not null default 0,
  changes jsonb not null default '[]',     -- [{name, old, new}]
  unmatched jsonb not null default '[]'    -- أسماء في الشيت مش لاقيها في البرنامج
);
alter table public.price_sync_log enable row level security;
drop policy if exists r_psl on public.price_sync_log;
create policy r_psl on public.price_sync_log for select to authenticated using (public.has_role('manager','accountant'));

create or replace function public.norm_name(t text) returns text
language sql immutable as $$
  select lower(regexp_replace(translate(coalesce(t,''), 'أإآىة', 'ااايه'), '\s+', ' ', 'g'))
$$;

-- p_items = [{name, price}] ؛ بتتنادي من دالة السيرفر (service role) بس
create or replace function public.sync_sale_prices(p_items jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare it jsonb; pr record; v numeric; n_total int := 0; n_up int := 0;
        ch jsonb := '[]'; um jsonb := '[]'; found_any boolean;
begin
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    continue when coalesce(trim(it->>'name'),'') = '';
    begin v := nullif(regexp_replace(it->>'price', '[^0-9.]', '', 'g'), '')::numeric; exception when others then v := null; end;
    continue when v is null or v <= 0;
    n_total := n_total + 1; found_any := false;
    for pr in select id, name, sale_price, kind from products
              where active and public.norm_name(name) = public.norm_name(trim(it->>'name')) loop
      found_any := true;
      continue when pr.kind in ('طيور','كتاكيت');
      if pr.sale_price is distinct from v then
        update products set sale_price = v where id = pr.id;
        n_up := n_up + 1;
        ch := ch || jsonb_build_object('name', pr.name, 'old', pr.sale_price, 'new', v);
      end if;
    end loop;
    if not found_any then um := um || to_jsonb(trim(it->>'name')); end if;
  end loop;
  insert into price_sync_log(total, updated, changes, unmatched) values (n_total, n_up, ch, um);
  return jsonb_build_object('total', n_total, 'updated', n_up, 'unmatched', jsonb_array_length(um));
end $$;
revoke all on function public.sync_sale_prices(jsonb) from public, anon, authenticated;
