-- 058: زيت العربيات على حساب «غيار زيت» بنفس نظام الجاز (047)
--   نفس جدول fuel_logs (البند item_id = زيت، المورد = غيار زيت). الزيت بالمبلغ: liters = 1 و price = المبلغ. التغيير الوحيد هنا:
--   ملحوظة المصروف الشهري بتاخد اسم البند (جاز/زيت) بدل «جاز» ثابتة. التجميع أصلا لكل عربية ولكل بند.
create or replace function public.post_fuel_month(p_supplier int, p_from date, p_to date, p_date date) returns int
language plpgsql security definer set search_path = public as $$
declare r record; eid bigint; n int := 0; def_item int;
begin
  if not has_role('manager','accountant') then raise exception 'مش مسموح'; end if;
  select id into def_item from expense_items where name = 'جاز' order by id limit 1;
  for r in
    select vehicle_id, coalesce(item_id, def_item) as item_id, sum(amount) amt, sum(liters) lit, count(*) cnt, array_agg(id) ids
    from fuel_logs where supplier_id = p_supplier and status = 'open' and log_date between p_from and p_to
    group by 1, 2 order by 1
  loop
    insert into expenses(exp_date, item_id, amount, vehicle_id, supplier_id, notes)
    values (p_date, r.item_id, r.amt, r.vehicle_id, p_supplier,
            format('%s من %s إلى %s: %s(%s مرة)', coalesce((select name from expense_items where id = r.item_id), 'جاز'), p_from, p_to,
                   case when (select name from expense_items where id = r.item_id) ~ 'زيت' then '' else trim(to_char(r.lit, 'FM999999990.##')) || ' لتر ' end, r.cnt))
    returning id into eid;
    update fuel_logs set status = 'posted', expense_id = eid, posted_at = now(), posted_by = auth.uid() where id = any(r.ids);
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'مفيش حركات مفتوحة في الفترة دي'; end if;
  return n;
end $$;
revoke execute on function public.post_fuel_month(int, date, date, date) from anon;
