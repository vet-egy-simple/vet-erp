-- 053: «تقفيل اليوم»: عمود «باقي في المخزن» بيتكتب بالإيد وبيتطرح من العجز. (طلب المستخدم 20/12)
-- عجز = بايت + شراء − بيع − راجع − نافق − باقي في المخزن
alter table day_carry add column if not exists left_qty numeric not null default 0;

drop function if exists public.day_summary(date);
create function public.day_summary(d date)
returns table(product_id int, grp text, carry numeric, bought numeric, sold numeric, ret numeric, dead numeric, left_qty numeric, short numeric)
language sql stable security definer set search_path to 'public' as $$
  with pr as (select id, sheet_group from products where (kind = 'طيور' or on_sheet) and active is not false),
  c as (select product_id, qty, left_qty from day_carry where biz_date = d),
  b as (select l.product_id, sum(case when p.is_return then -l.qty else l.qty end) q from purchases p join purchase_lines l on l.purchase_id = p.id
        where p.purchase_date = d and p.status <> 'cancelled' group by 1),
  s as (select l.product_id, sum(l.qty) q from invoices i join invoice_lines l on l.invoice_id = i.id and l.active
        where i.biz_date = d and i.status <> 'cancelled' group by 1),
  m as (select product_id, sum(case when kind = 'return' then qty else 0 end) r, sum(case when kind = 'dead' then qty else 0 end) dd
        from driver_moves where biz_date = d and status = 'posted' group by 1)
  select pr.id, pr.sheet_group, coalesce(c.qty, 0), coalesce(b.q, 0), coalesce(s.q, 0), coalesce(m.r, 0), coalesce(m.dd, 0), coalesce(c.left_qty, 0),
    coalesce(c.qty, 0) + coalesce(b.q, 0) - coalesce(s.q, 0) - coalesce(m.r, 0) - coalesce(m.dd, 0) - coalesce(c.left_qty, 0)
  from pr left join c on c.product_id = pr.id left join b on b.product_id = pr.id left join s on s.product_id = pr.id left join m on m.product_id = pr.id
  where has_role('manager','accountant','reviewer');
$$;
revoke execute on function public.day_summary(date) from anon;

-- set_day_carry: كل عنصر فيه qty (البايت) و/أو left (الباقي في المخزن)؛ اللي مش مبعوت بيفضل زي ما هو
create or replace function public.set_day_carry(p_date date, p jsonb)
returns int language plpgsql security definer set search_path to 'public' as $$
declare x jsonb; n int := 0;
begin
  perform require_role('manager','accountant');
  if day_closed(p_date) then raise exception 'اليوم ده اتقفل. افتحه الأول'; end if;
  for x in select * from jsonb_array_elements(p) loop
    if coalesce((x->>'qty')::numeric, 0) < 0 or coalesce((x->>'left')::numeric, 0) < 0 then raise exception 'مفيش أعداد بالسالب'; end if;
    insert into day_carry(biz_date, product_id, qty, left_qty)
      values (p_date, (x->>'product_id')::int, coalesce((x->>'qty')::numeric, 0), coalesce((x->>'left')::numeric, 0))
      on conflict (biz_date, product_id) do update set
        qty = case when x ? 'qty' then excluded.qty else day_carry.qty end,
        left_qty = case when x ? 'left' then excluded.left_qty else day_carry.left_qty end,
        updated_by = auth.uid(), updated_at = now();
    n := n + 1;
  end loop;
  return n;
end $$;
