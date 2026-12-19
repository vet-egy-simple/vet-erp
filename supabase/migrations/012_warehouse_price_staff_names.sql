-- 012: أمين المخزن يقدر يعدّل سعر الصنف في الفاتورة (الافتراضي = سعر البيع في الحسابات)
--      + أسماء الموظفين تظهر لكل اليوزرات (عشان اسم أمين المخزن يتطبع على الفاتورة عند مسؤول الحجوزات)
-- يتشغل مرة واحدة بعد 011.

create or replace function public.create_warehouse_invoice(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare cid int; iid bigint; ln jsonb; pr record; v_price numeric;
begin
  perform public.require_role('warehouse','accountant','manager');
  if jsonb_array_length(coalesce(p->'lines','[]')) = 0 then raise exception 'الفاتورة فاضية'; end if;
  cid := (p->>'customer_id')::int;
  if cid is null then
    if coalesce(trim(p#>>'{customer,name}'),'') = '' then raise exception 'اختار العميل أو اكتب اسمه'; end if;
    insert into customers(name, phone, address, rep_id)
    values (trim(p#>>'{customer,name}'), nullif(trim(p#>>'{customer,phone}'),''),
            nullif(trim(p#>>'{customer,address}'),''), (p#>>'{customer,rep_id}')::int)
    returning id into cid;
  end if;
  insert into invoices(customer_id, rep_id, discount, notes, source, status)
  values (cid, coalesce((p->>'rep_id')::int, (select rep_id from customers where id = cid)),
          coalesce((p->>'discount')::numeric, 0), p->>'notes', 'warehouse', 'pending')
  returning id into iid;
  for ln in select * from jsonb_array_elements(p->'lines') loop
    select * into pr from products where id = (ln->>'product_id')::int and active;
    if not found then raise exception 'صنف مش موجود'; end if;
    v_price := coalesce(nullif(ln->>'price','')::numeric, pr.sale_price);
    if v_price is null or v_price <= 0 then raise exception 'الصنف % من غير سعر', pr.name; end if;
    insert into invoice_lines(invoice_id, product_id, qty, price)
    values (iid, pr.id, (ln->>'qty')::numeric, v_price);
  end loop;
  return iid;
end $$;

create or replace function public.staff_names() returns table(id uuid, full_name text, role text, active boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name, p.role::text, p.active from profiles p where public.my_role() is not null;
$$;
revoke all on function public.staff_names() from public, anon;
grant execute on function public.staff_names() to authenticated;
