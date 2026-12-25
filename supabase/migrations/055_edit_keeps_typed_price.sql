-- 055: تعديل فاتورة معتمدة بنوع سعر خاص (أحمد خليفة +75%، بني سويف بالتكلفة، قبلي) كان بيرجّع الأسعار القديمة.
-- السبب: edit_sale_invoice2 كانت بتنادي apply_price_mode بعد التعديل، وهي بتدوّر على آخر سطر قديم لنفس الصنف
-- في نفس الفاتورة وتحط سعره، فالسعر اللي المحاسب كتبه كان بيتمسح ويرجع زي ما كان (والسجل بيقول اتعدل).
-- الحل: في التعديل السعر اللي اتكتب هو اللي بيتحفظ؛ بنسجّل نوع السعر وسعر الطباعة (قبلي) بس.
-- وكمان الطيور والكتاكيت مبتتسعّرش أوتوماتيك (+75% والتكلفة وقبلي للمستلزمات والأدوية بس): سعرها اللي اتكتب بيفضل.

create or replace function public.apply_price_mode(p_invoice bigint, p_mode text) returns void
language plpgsql security definer set search_path = public as $$
declare l record; o record; sp record; m text := nullif(p_mode, '');
begin
  if m is not null and m not in ('k75','cost','qebli') then raise exception 'نوع سعر غلط'; end if;
  update invoices set price_mode = m where id = p_invoice;
  for l in select * from invoice_lines where invoice_id = p_invoice and active loop
    if m is null then
      update invoice_lines set price_mode = null, print_price = null where id = l.id;
      continue;
    end if;
    if (select kind from products where id = l.product_id) in ('طيور', 'كتاكيت') then
      update invoice_lines set price_mode = m where id = l.id;
      continue;
    end if;
    select price, print_price into o from invoice_lines x
     where x.product_id = l.product_id and x.price_mode = m and x.id <> l.id
       and ((x.invoice_id = p_invoice and not x.active)
            or x.invoice_id in (select id from invoices where merged_into = p_invoice))
     order by x.id desc limit 1;
    if found then
      update invoice_lines set price = o.price, print_price = o.print_price, price_mode = m where id = l.id;
    else
      sp := public.special_price(m, l.product_id);
      update invoice_lines set price = sp.price, print_price = sp.print_price, price_mode = m where id = l.id;
    end if;
  end loop;
end $$;
revoke all on function public.apply_price_mode(bigint, text) from public, anon, authenticated;

create or replace function public.edit_sale_invoice2(p_id bigint, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb; l record; o record; sp record;
        m text := nullif(coalesce(p->>'price_mode', (select price_mode from invoices where id = p_id)), '');
begin
  r := public.edit_sale_invoice(p_id, p);
  if m is not null and m not in ('k75','cost','qebli') then raise exception 'نوع سعر غلط'; end if;
  update invoices set price_mode = m where id = p_id;
  for l in select * from invoice_lines where invoice_id = p_id and active loop
    if m is null then
      update invoice_lines set price_mode = null, print_price = null where id = l.id;
      continue;
    end if;
    -- السعر زي ما المحاسب كتبه؛ سعر الطباعة من السطر القديم لو موجود وإلا من القائمة
    select print_price into o from invoice_lines x
     where x.invoice_id = p_id and not x.active and x.product_id = l.product_id and x.price_mode = m
     order by x.id desc limit 1;
    if found then
      update invoice_lines set price_mode = m, print_price = o.print_price where id = l.id;
    else
      sp := public.special_price(m, l.product_id);
      update invoice_lines set price_mode = m, print_price = sp.print_price where id = l.id;
    end if;
  end loop;
  return r;
end $$;
grant execute on function public.edit_sale_invoice2(bigint, jsonb) to authenticated;
