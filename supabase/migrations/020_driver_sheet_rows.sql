-- 020: ورقة المندوب: صفي «الراجع» و«النافق» بيتكتبوا آخر اليوم وزرار حساب الورقة + إخفاء مناديب من ورقة التوزيع
-- لازم يتشغل بعد 019

alter table public.people add column if not exists birds_sheet boolean not null default true;
-- طلب المستخدم: باسم وسالم ومحمود رجب مش في ورقة التوزيع (الحركات القديمة زي ما هي)
update public.people set birds_sheet = false
 where kind = 'driver' and (public.norm_name(name) like public.norm_name('باسم%') or public.norm_name(name) like public.norm_name('سالم%') or public.norm_name(name) like public.norm_name('محمود رجب%'));

create or replace function public.set_birds_sheet(p_id int, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_role('manager','accountant');
  update people set birds_sheet = p_on where id = p_id and kind = 'driver';
end $$;

-- النافق والراجع من الورقة ممكن يتصححوا بالسالب
alter table public.driver_moves drop constraint if exists driver_moves_qty_ok;
alter table public.driver_moves add constraint driver_moves_qty_ok check (qty <> 0);

-- p: [{product_id, dead, ret}] = الإجمالي المطلوب لكل صنف، والفرق بيتسجل حركة
create or replace function public.set_driver_sheet(p_date date, p_driver int, p jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare x jsonb; pr int; k text; want numeric; cur numeric; n int := 0; nm text; sid bigint;
begin
  perform require_role('manager','accountant');
  if is_month_closed(p_date) then raise exception 'الشهر ده مقفول'; end if;
  if driver_day_closed(p_date, p_driver) then raise exception 'يوم المندوب ده اتقفل. افتحه الأول'; end if;
  select name into nm from people where id = p_driver;
  for x in select * from jsonb_array_elements(p) loop
    pr := (x->>'product_id')::int;
    if not exists(select 1 from products where id = pr and kind = 'طيور') then raise exception 'صنف مش من الطيور'; end if;
    foreach k in array array['dead','return'] loop
      want := coalesce(nullif(x->>(case k when 'dead' then 'dead' else 'ret' end), '')::numeric, 0);
      if want < 0 then raise exception 'العدد مينفعش يبقى بالسالب'; end if;
      select coalesce(sum(qty), 0) into cur from driver_moves where biz_date = p_date and driver_id = p_driver and product_id = pr and kind = k and status = 'posted';
      if want <> cur then
        sid := null;
        if k = 'dead' then   -- النافق بيتخصم من المخزون (والتصحيح بالسالب بيرجّعه)
          insert into stock_moves(product_id, warehouse_id, qty, ref_type, move_date, note)
          values (pr, 1, -(want - cur), 'adjust', p_date, 'نافق مع المندوب ' || coalesce(nm, '') || ' (ورقة المندوب)') returning id into sid;
        end if;
        insert into driver_moves(biz_date, driver_id, product_id, kind, qty, reason, stock_move_id)
        values (p_date, p_driver, pr, k, want - cur, 'ورقة المندوب', sid);
        n := n + 1;
      end if;
    end loop;
  end loop;
  return n;
end $$;

grant execute on function public.set_birds_sheet(int, boolean), public.set_driver_sheet(date, int, jsonb) to authenticated;
