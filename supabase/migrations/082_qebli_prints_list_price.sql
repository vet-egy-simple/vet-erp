-- 082: سعر البيع بقى واحد لبحري وقبلي (طلب عبدالفتاح 2/1/2027)
--   عميل الصعيد (qebli): حسابنا مع أمان = الشراء + نص المكسب (زي ما هو)، والفاتورة بتتطبع بسعر الليستة العادي (sale_price)
--   مخزن الصعيد (cost): بسعر الشراء (زي ما هو)
-- كان سعر الطباعة بييجي من products.qebli_price، فلو اتعدل سعر البيع أو اتحدّث من الشيت القديم كان بيطبع سعر قديم.
create or replace function public.special_price(p_mode text, p_product int, out price numeric, out print_price numeric)
language plpgsql stable security definer set search_path = public as $$
declare w numeric; s numeric;
begin
  select wholesale_price, sale_price into w, s from products where id = p_product;
  if p_mode = 'k75' then
    price := case when w > 0 and s > 0 then round(w + 0.75 * (s - w), 2) else s end;
  elsif p_mode = 'cost' then
    price := case when w > 0 then w else s end;
  elsif p_mode = 'qebli' then
    price := case when w > 0 and s > 0 then round(w + 0.5 * (s - w), 2) else s end;
    print_price := s;
  else
    price := s;
  end if;
end $$;

create or replace function public.special_prices(p_mode text)
returns table(id int, price numeric, print_price numeric, missing text)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_role('warehouse','accountant','manager');
  if p_mode not in ('k75','cost','qebli') then raise exception 'نوع سعر غلط'; end if;
  return query
  select pr.id, sp.price, sp.print_price,
         nullif(concat_ws(' و', case when coalesce(pr.wholesale_price, 0) <= 0 then 'سعر الشراء' end,
                               case when p_mode <> 'cost' and coalesce(pr.sale_price, 0) <= 0 then 'سعر البيع' end), '')
    from products pr cross join lateral public.special_price(p_mode, pr.id) sp
   where pr.active;
end $$;
