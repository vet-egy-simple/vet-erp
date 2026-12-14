-- 030: أمين المخزن يختار عميل من السيستم، أو يكتب اسم بإيده.
-- الاسم اليدوي بيتحفظ على الفاتورة بس: مبيعملش عميل ولا حساب ولا رصيد. المحاسب (المرجع) بيربطه بعميل وقت الاعتماد.
alter table public.invoices alter column customer_id drop not null;
alter table public.invoices add column if not exists customer_text text;
alter table public.invoices add column if not exists customer_phone_text text;
alter table public.invoices add column if not exists customer_address_text text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'invoices_customer_chk') then
    alter table public.invoices add constraint invoices_customer_chk
      check (customer_id is not null or (status <> 'approved' and coalesce(trim(customer_text), '') <> ''));
  end if;
end $$;
-- العملاء الجداد بيتضافوا من الحسابات بس
alter policy w_cust_i on public.customers with check (public.has_role('manager','accountant'));

create or replace function public.create_warehouse_invoice(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare cid int; iid bigint; ln jsonb; pr record; v_price numeric;
begin
  perform public.require_role('warehouse','accountant','manager');
  if jsonb_array_length(coalesce(p->'lines','[]')) = 0 then raise exception 'الفاتورة فاضية'; end if;
  cid := (p->>'customer_id')::int;
  if cid is null and coalesce(trim(p#>>'{customer,name}'),'') = '' then raise exception 'اختار العميل أو اكتب اسمه'; end if;
  insert into invoices(customer_id, customer_text, customer_phone_text, customer_address_text, rep_id, discount, notes, source, status)
  values (cid,
          case when cid is null then trim(p#>>'{customer,name}') end,
          case when cid is null then nullif(trim(p#>>'{customer,phone}'),'') end,
          case when cid is null then nullif(trim(p#>>'{customer,address}'),'') end,
          coalesce((p->>'rep_id')::int, (p#>>'{customer,rep_id}')::int, (select rep_id from customers where id = cid)),
          coalesce((p->>'discount')::numeric, 0), p->>'notes', 'warehouse', 'pending')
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

CREATE OR REPLACE FUNCTION public.update_warehouse_invoice(p_id bigint, p jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare inv record; cid int; ln jsonb; pr record; v_price numeric;
begin
  perform public.require_role('warehouse','accountant','manager');
  select * into inv from invoices where id = p_id for update;
  if not found then raise exception 'الفاتورة مش موجودة'; end if;
  if inv.status <> 'pending' then raise exception 'الفاتورة دي اتعتمدت أو اتلغت من الحسابات، ومينفعش تتعدل'; end if;
  if public.my_role() = 'warehouse' and inv.created_by is distinct from auth.uid() then raise exception 'تقدر تعدّل الفواتير اللي انت عملتها بس'; end if;
  if jsonb_array_length(coalesce(p->'lines','[]')) = 0 then raise exception 'الفاتورة فاضية'; end if;
  cid := (p->>'customer_id')::int;
  if cid is null and coalesce(trim(p#>>'{customer,name}'),'') = '' then raise exception 'اختار العميل أو اكتب اسمه'; end if;
  -- الاسم المكتوب يدوي بيتحفظ على الفاتورة بس (مفيش عميل جديد ولا حساب)، والمحاسب بيربطه وقت الاعتماد
  update invoices set customer_id = cid,
                      customer_text = case when cid is null then trim(p#>>'{customer,name}') end,
                      customer_phone_text = case when cid is null then nullif(trim(p#>>'{customer,phone}'),'') end,
                      customer_address_text = case when cid is null then nullif(trim(p#>>'{customer,address}'),'') end,
                      rep_id = coalesce((p#>>'{customer,rep_id}')::int, (select rep_id from customers where id = cid), rep_id),
                      discount = coalesce((p->>'discount')::numeric, 0), notes = p->>'notes',
                      printed_at = null, printed_by = null   -- اتعدلت: لازم تتطبع تاني
   where id = p_id;
  update invoice_lines set active = false where invoice_id = p_id and active;
  for ln in select * from jsonb_array_elements(p->'lines') loop
    select * into pr from products where id = (ln->>'product_id')::int and active;
    if not found then raise exception 'صنف مش موجود'; end if;
    if coalesce((ln->>'qty')::numeric, 0) <= 0 then raise exception 'راجع الكميات'; end if;
    v_price := coalesce(nullif(ln->>'price','')::numeric, pr.sale_price);
    if v_price is null or v_price <= 0 then raise exception 'الصنف % من غير سعر', pr.name; end if;
    insert into invoice_lines(invoice_id, product_id, qty, price) values (p_id, pr.id, (ln->>'qty')::numeric, v_price);
  end loop;
  return p_id;
end $function$;
