-- 071: «تعديل الرصيد» من شاشة المخزون (المدير بس): بيكتب الرصيد الصحيح والسبب، والفرق بيتسجل حركة «تسوية».
-- p_seen = الرصيد اللي كان ظاهر قدامه؛ لو اتغير (فاتورة اتعتمدت، أو ضغطة مكررة) العملية بترفض بدل ما تحسب فرق غلط.
create or replace function public.adjust_stock(p_product int, p_qty numeric, p_seen numeric, p_reason text) returns numeric
language plpgsql security definer set search_path = public as $$
declare cur numeric; wh int; why text := trim(coalesce(p_reason, ''));
begin
  perform public.require_role('manager');
  if p_qty is null or p_qty < 0 or p_qty <> round(p_qty, 3) then raise exception 'اكتب رصيد صحيح'; end if;
  if why = '' then raise exception 'اكتب سبب التعديل'; end if;
  perform 1 from products where id = p_product and active for update;
  if not found then raise exception 'الصنف مش موجود'; end if;
  select min(id) into wh from warehouses;
  select coalesce(sum(qty), 0) into cur from stock_moves where product_id = p_product and warehouse_id = wh;
  if p_seen is distinct from cur then raise exception 'الرصيد اتغير وبقى %، راجعه وعدّل تاني', trim_scale(cur); end if;
  if p_qty = cur then raise exception 'الرصيد هو هو، مفيش فرق'; end if;
  insert into stock_moves(product_id, warehouse_id, qty, ref_type, note)
  values (p_product, wh, p_qty - cur, 'adjust', format('تعديل رصيد من %s إلى %s: %s', trim_scale(cur), trim_scale(p_qty), why));
  return p_qty;
end $$;
revoke all on function public.adjust_stock(int, numeric, numeric, text) from public, anon;
grant execute on function public.adjust_stock(int, numeric, numeric, text) to authenticated;
