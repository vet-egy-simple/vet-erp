-- 079: السعر في الفواتير الخاصة (+75% / تكلفة / قبلي) بقى يتكتب بالإيد لأمين المخزن والمحاسب والمدير. الأوتوماتيك بقى اقتراح بس.
-- الواجهة بتبعت مع كل سطر: manual = سعر الحسابات المكتوب يتحفظ زي ما هو، وprint = السعر المطبوع للعميل (قبلي).
-- من غيرهم (جهاز لسه على نسخة قديمة) بيشتغل زي الأول بالظبط.
create or replace function public.apply_price_mode(p_invoice bigint, p_mode text, p_lines jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare l record; o record; sp record; e jsonb; vp numeric; vq numeric; m text := nullif(p_mode, '');
begin
  if m is not null and m not in ('k75','cost','qebli') then raise exception 'نوع سعر غلط'; end if;
  update invoices set price_mode = m where id = p_invoice;
  for l in select il.*, pr.kind, row_number() over (order by il.id) as rn from invoice_lines il join products pr on pr.id = il.product_id
            where il.invoice_id = p_invoice and il.active order by il.id loop
    if m is null then
      update invoice_lines set price_mode = null, print_price = null where id = l.id;
      continue;
    end if;
    if l.kind in ('طيور', 'كتاكيت') then
      update invoice_lines set price_mode = m where id = l.id;
      continue;
    end if;
    -- السطور بتتسجل بنفس ترتيب ما اتبعتت
    e := p_lines -> (l.rn - 1)::int;
    if e is not null and (e->>'product_id')::int is distinct from l.product_id then e := null; end if;
    select price, print_price into o from invoice_lines x
     where x.product_id = l.product_id and x.price_mode = m and x.id <> l.id
       and ((x.invoice_id = p_invoice and not x.active)
            or x.invoice_id in (select id from invoices where merged_into = p_invoice))
     order by x.id desc limit 1;
    if found then vp := o.price; vq := o.print_price;
    else sp := public.special_price(m, l.product_id); vp := sp.price; vq := sp.print_price;
    end if;
    if coalesce((e->>'manual')::boolean, false) then vp := l.price; end if;
    if m = 'qebli' and coalesce(nullif(e->>'print', '')::numeric, 0) > 0 then vq := round((e->>'print')::numeric, 2); end if;
    update invoice_lines set price = vp, print_price = vq, price_mode = m where id = l.id;
  end loop;
end $$;
revoke all on function public.apply_price_mode(bigint, text, jsonb) from public, anon, authenticated;

create or replace function public.create_warehouse_invoice2(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare iid bigint;
begin
  iid := public.create_warehouse_invoice(p);
  perform public.apply_price_mode(iid, p->>'price_mode', p->'lines');
  return iid;
end $$;
create or replace function public.update_warehouse_invoice2(p_id bigint, p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare iid bigint;
begin
  iid := public.update_warehouse_invoice(p_id, p);
  perform public.apply_price_mode(iid, p->>'price_mode', p->'lines');
  return iid;
end $$;
create or replace function public.approve_invoice2(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  r := public.approve_invoice(p);
  if coalesce((r->>'dup')::boolean, false) then return r; end if;
  perform public.apply_price_mode((r->>'id')::bigint, p->>'price_mode', p->'lines');
  return r;
end $$;
create or replace function public.save_pending_invoice2(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  r := public.save_pending_invoice(p);
  perform public.apply_price_mode((r->>'id')::bigint, p->>'price_mode', p->'lines');
  return r;
end $$;

-- تعديل المعتمدة: السعر أصلًا بيتحفظ زي المكتوب (055)، وبقى السعر المطبوع كمان لو اتبعت
create or replace function public.edit_sale_invoice2(p_id bigint, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb; l record; o record; sp record; e jsonb; vq numeric;
        m text := nullif(coalesce(p->>'price_mode', (select price_mode from invoices where id = p_id)), '');
begin
  r := public.edit_sale_invoice(p_id, p);
  if m is not null and m not in ('k75','cost','qebli') then raise exception 'نوع سعر غلط'; end if;
  update invoices set price_mode = m where id = p_id;
  for l in select il.*, row_number() over (order by il.id) as rn from invoice_lines il where il.invoice_id = p_id and il.active order by il.id loop
    if m is null then
      update invoice_lines set price_mode = null, print_price = null where id = l.id;
      continue;
    end if;
    select print_price into o from invoice_lines x
     where x.invoice_id = p_id and not x.active and x.product_id = l.product_id and x.price_mode = m
     order by x.id desc limit 1;
    if found then vq := o.print_price;
    else sp := public.special_price(m, l.product_id); vq := sp.print_price;
    end if;
    e := (p->'lines') -> (l.rn - 1)::int;
    if m = 'qebli' and (e->>'product_id')::int = l.product_id and coalesce(nullif(e->>'print', '')::numeric, 0) > 0 then vq := round((e->>'print')::numeric, 2); end if;
    update invoice_lines set price_mode = m, print_price = vq where id = l.id;
  end loop;
  return r;
end $$;
