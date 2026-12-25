-- 011: أمين المخزن يحدد حد النواقص لكل صنف + مسؤول الحجوزات يعلّم الفواتير اللي اتطبعت
-- يتشغل مرة واحدة بعد 010.

-- حد النواقص: أمين المخزن والمحاسب والمدير (من غير ما يقدر يغيّر أي حاجة تانية في الصنف)
create or replace function public.set_min_qty(p_id bigint, p_qty numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_role('warehouse','accountant','manager');
  if p_qty is null or p_qty < 0 then raise exception 'حد النواقص لازم يبقى صفر أو أكتر'; end if;
  update products set min_qty = p_qty where id = p_id;
  if not found then raise exception 'الصنف مش موجود'; end if;
end $$;
revoke all on function public.set_min_qty(bigint, numeric) from public, anon;
grant execute on function public.set_min_qty(bigint, numeric) to authenticated;

-- الطباعة: مين طبع الفاتورة وإمتى (أول مرة)، وعدد مرات الطباعة
alter table public.invoices add column if not exists printed_at timestamptz;
alter table public.invoices add column if not exists printed_by uuid references public.profiles(id);
alter table public.invoices add column if not exists print_count int not null default 0;

create or replace function public.mark_printed(p_ids bigint[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform public.require_role('bookings','warehouse','accountant','manager');
  update invoices set printed_at = coalesce(printed_at, now()),
                      printed_by = coalesce(printed_by, auth.uid()),
                      print_count = print_count + 1
   where id = any(p_ids) and status <> 'cancelled';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.mark_printed(bigint[]) from public, anon;
grant execute on function public.mark_printed(bigint[]) to authenticated;
