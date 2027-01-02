-- 014: أمين المخزن يعدّل أو يلغي فاتورة هو عملها — بشرط إنها لسه مستنية اعتماد الحسابات.
--      + التحديث اللحظي (Realtime) للفواتير عند كل اليوزرات.
-- يتشغل مرة واحدة بعد 013 (وآمن لو اتكرر).

-- تعديل فاتورة مخزن مستنية: p = نفس شكل create_warehouse_invoice {customer_id | customer:{...}, discount, notes, lines:[{product_id, qty, price}]}
create or replace function public.update_warehouse_invoice(p_id bigint, p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare inv record; cid int; ln jsonb; pr record; v_price numeric;
begin
  perform public.require_role('warehouse','accountant','manager');
  select * into inv from invoices where id = p_id for update;
  if not found then raise exception 'الفاتورة مش موجودة'; end if;
  if inv.status <> 'pending' then raise exception 'الفاتورة دي اتعتمدت أو اتلغت من الحسابات، ومينفعش تتعدل'; end if;
  if public.my_role() = 'warehouse' and inv.created_by is distinct from auth.uid() then raise exception 'تقدر تعدّل الفواتير اللي انت عملتها بس'; end if;
  if jsonb_array_length(coalesce(p->'lines','[]')) = 0 then raise exception 'الفاتورة فاضية'; end if;
  cid := (p->>'customer_id')::int;
  if cid is null then
    if coalesce(trim(p#>>'{customer,name}'),'') = '' then raise exception 'اختار العميل أو اكتب اسمه'; end if;
    insert into customers(name, phone, address, rep_id)
    values (trim(p#>>'{customer,name}'), nullif(trim(p#>>'{customer,phone}'),''),
            nullif(trim(p#>>'{customer,address}'),''), (p#>>'{customer,rep_id}')::int)
    returning id into cid;
  end if;
  update invoices set customer_id = cid, discount = coalesce((p->>'discount')::numeric, 0), notes = p->>'notes',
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
end $$;
revoke all on function public.update_warehouse_invoice(bigint, jsonb) from public, anon;
grant execute on function public.update_warehouse_invoice(bigint, jsonb) to authenticated;

-- إلغاء فاتورة مخزن مستنية (بسبب، من غير مسح). مفيش حركة مخزون لأنها لسه متعتمدتش.
create or replace function public.cancel_warehouse_invoice(p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare inv record;
begin
  perform public.require_role('warehouse','accountant','manager');
  if coalesce(trim(p_reason),'') = '' then raise exception 'لازم تكتب سبب الإلغاء'; end if;
  select * into inv from invoices where id = p_id for update;
  if not found then raise exception 'الفاتورة مش موجودة'; end if;
  if inv.status <> 'pending' then raise exception 'الفاتورة دي اتعتمدت أو اتلغت من الحسابات، ومينفعش تتلغي من هنا'; end if;
  if public.my_role() = 'warehouse' and inv.created_by is distinct from auth.uid() then raise exception 'تقدر تلغي الفواتير اللي انت عملتها بس'; end if;
  update invoices set status = 'cancelled', cancel_reason = trim(p_reason),
                      delivered_ack_at = now(), delivered_ack_by = auth.uid()   -- هو اللي لغاها، فمش محتاجة «راجعلك»
   where id = p_id;
end $$;
revoke all on function public.cancel_warehouse_invoice(bigint, text) from public, anon;
grant execute on function public.cancel_warehouse_invoice(bigint, text) to authenticated;

-- التحديث اللحظي: أي تغيير في الفواتير يوصل لكل الشاشات المفتوحة
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'invoices') then
    execute 'alter publication supabase_realtime add table public.invoices';
  end if;
end $$;
