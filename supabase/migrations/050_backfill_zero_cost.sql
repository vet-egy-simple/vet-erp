-- 20/12: لما سعر جملة صنف يتكتب (> 0)، أي سطر فاتورة للصنف ده تكلفته صفر/فاضية ياخد السعر الجديد
create or replace function public.fill_zero_cost_lines() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if coalesce(new.wholesale_price,0) > 0 and new.wholesale_price is distinct from old.wholesale_price then
    update invoice_lines set cost = new.wholesale_price
     where product_id = new.id and coalesce(cost,0) = 0;
  end if;
  return new;
end $$;
revoke all on function public.fill_zero_cost_lines() from public, anon, authenticated;
drop trigger if exists trg_fill_zero_cost on products;
create trigger trg_fill_zero_cost after update of wholesale_price on products
  for each row execute function public.fill_zero_cost_lines();

-- تصحيح مرة واحدة للسطور القديمة
update invoice_lines l set cost = p.wholesale_price
  from products p where p.id = l.product_id and coalesce(l.cost,0) = 0 and p.wholesale_price > 0;
