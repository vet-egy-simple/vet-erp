-- 034: الشغل من غير نت. كل عملية بتتعمل أوفلاين ليها رقم مميز (client_uid) من الجهاز،
-- فلو الرفع اتقطع واتعاد، العملية مبتتسجلش مرتين. مفيش أي تغيير في طريقة الحساب.
alter table public.invoices          add column if not exists client_uid uuid;
alter table public.customer_payments add column if not exists client_uid uuid;
alter table public.expenses          add column if not exists client_uid uuid;
create unique index if not exists invoices_client_uid on public.invoices(client_uid) where client_uid is not null;
create unique index if not exists customer_payments_client_uid on public.customer_payments(client_uid) where client_uid is not null;
create unique index if not exists expenses_client_uid on public.expenses(client_uid) where client_uid is not null;

-- فاتورة أمين المخزن (نفس 030) + client_uid: لو الفاتورة دي اترفعت قبل كده بيرجع رقمها من غير ما يعمل واحدة جديدة
create or replace function public.create_warehouse_invoice(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare cid int; iid bigint; ln jsonb; pr record; v_price numeric; cu uuid;
begin
  perform public.require_role('warehouse','accountant','manager');
  cu := nullif(p->>'client_uid','')::uuid;
  if cu is not null then
    select id into iid from invoices where client_uid = cu;
    if found then return iid; end if;
  end if;
  if jsonb_array_length(coalesce(p->'lines','[]')) = 0 then raise exception 'الفاتورة فاضية'; end if;
  cid := (p->>'customer_id')::int;
  if cid is null and coalesce(trim(p#>>'{customer,name}'),'') = '' then raise exception 'اختار العميل أو اكتب اسمه'; end if;
  insert into invoices(customer_id, customer_text, customer_phone_text, customer_address_text, rep_id, discount, notes, source, status, client_uid)
  values (cid,
          case when cid is null then trim(p#>>'{customer,name}') end,
          case when cid is null then nullif(trim(p#>>'{customer,phone}'),'') end,
          case when cid is null then nullif(trim(p#>>'{customer,address}'),'') end,
          coalesce((p->>'rep_id')::int, (p#>>'{customer,rep_id}')::int, (select rep_id from customers where id = cid)),
          coalesce((p->>'discount')::numeric, 0), p->>'notes', 'warehouse', 'pending', cu)
  returning id into iid;
  for ln in select * from jsonb_array_elements(p->'lines') loop
    select * into pr from products where id = (ln->>'product_id')::int and active;
    if not found then raise exception 'صنف مش موجود'; end if;
    if coalesce((ln->>'qty')::numeric, 0) <= 0 then raise exception 'راجع الكميات'; end if;
    v_price := coalesce(nullif(ln->>'price','')::numeric, pr.sale_price);
    if v_price is null or v_price <= 0 then raise exception 'الصنف % من غير سعر', pr.name; end if;
    insert into invoice_lines(invoice_id, product_id, qty, price)
    values (iid, pr.id, (ln->>'qty')::numeric, v_price);
  end loop;
  return iid;
end $$;
