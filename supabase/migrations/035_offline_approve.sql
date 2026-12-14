-- 035: اعتماد الفواتير من غير نت (قرار المستخدم 14/12).
-- الاعتماد بيتحفظ على جهاز المحاسب، وبيترفع بالترتيب لما النت يرجع:
--  * approve_uid = رقم مميز من الجهاز: لو الرفع اتعاد مبيتعتمدش مرتين.
--  * يوم الاعتماد (biz_date) ووقته = اليوم/الوقت الحقيقي اللي المحاسب اعتمد فيه، مش وقت الرفع (عشان مكسب اليوم يفضل صح).
--  * لو الفاتورة اتعتمدت/اتلغت من جهاز تاني قبل الرفع، أو الشهر اتقفل: بيترفض بسبب واضح ويستنى قرار.
--  * المخزون مش بيمنع الاعتماد (زي ما هو من الأول)، والمدير بيشوف المخزون السالب في التقارير.
--  * كل اعتماد اترفع من غير نت بيتسجل في السجل (OFFLINE_APPROVE) بوقته الحقيقي ووقت الرفع.
alter table public.invoices add column if not exists approve_uid uuid;
create unique index if not exists invoices_approve_uid on public.invoices(approve_uid) where approve_uid is not null;

create or replace function public.approve_invoice(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare iid bigint; ino bigint; ln jsonb; mid bigint; pr record; st text; paid numeric; cu uuid; bd date; at timestamptz;
begin
  perform public.require_role('accountant','manager');
  -- اعتماد اتعمل من غير نت: لو اترفع قبل كده بيرجع نفس النتيجة من غير ما يتكرر
  cu := nullif(p->>'client_uid','')::uuid;
  if cu is not null then
    select id, invoice_no into iid, ino from invoices where approve_uid = cu;
    if found then return jsonb_build_object('id', iid, 'invoice_no', ino, 'dup', true); end if;
  end if;
  -- يوم ووقت الاعتماد الحقيقي (لو اتعمل أوفلاين واترفع بعدين)، من غير ما يبقى في المستقبل أو أقدم من أسبوع
  bd := least(coalesce(nullif(p->>'offline_day','')::date, cairo_today()), cairo_today());
  if bd < cairo_today() - 7 then bd := cairo_today(); end if;
  if public.is_month_closed(bd) then raise exception 'الشهر بتاع يوم % اتقفل، ومينفعش تتعتمد فيه فواتير', bd; end if;
  at := least(coalesce(nullif(p->>'offline_at','')::timestamptz, now()), now());
  if at < now() - interval '8 days' then at := now(); end if;
  if jsonb_array_length(coalesce(p->'lines','[]')) = 0 then raise exception 'الفاتورة فاضية'; end if;
  if coalesce(trim(p->>'approver_name'),'') = '' then raise exception 'اختار اسم المحاسب الشغال'; end if;
  paid := coalesce((p->>'paid')::numeric, 0);
  if paid < 0 then raise exception 'المدفوع مينفعش يبقى بالسالب'; end if;
  iid := (p->>'id')::bigint;

  if iid is not null then
    select status into st from invoices where id = iid for update;
    if st is distinct from 'pending' then raise exception 'الفاتورة دي مش مستنية اعتماد (اتعتمدت أو اتلغت أو اتسحبت من جهاز تاني)'; end if;
    update invoice_lines set active = false where invoice_id = iid and active;
    update invoices set customer_id = (p->>'customer_id')::int,
                        driver_id = (p->>'driver_id')::int,
                        rep_id = coalesce((p->>'rep_id')::int, rep_id),
                        discount = coalesce((p->>'discount')::numeric, 0),
                        notes = p->>'notes',
                        sale_type = coalesce(nullif(p->>'sale_type',''), sale_type)
     where id = iid;
  else
    insert into invoices(customer_id, driver_id, rep_id, discount, notes, source, status, sale_type)
    values ((p->>'customer_id')::int, (p->>'driver_id')::int,
            coalesce((p->>'rep_id')::int, (select rep_id from customers where id = (p->>'customer_id')::int)),
            coalesce((p->>'discount')::numeric, 0), p->>'notes', 'accountant', 'pending',
            coalesce(nullif(p->>'sale_type',''), 'جملة'))
    returning id into iid;
  end if;

  for mid in select (x)::bigint from jsonb_array_elements_text(coalesce(p->'merge_ids','[]')) x loop
    if mid = iid then continue; end if;
    update invoices set status = 'merged', merged_into = iid where id = mid and status = 'pending';
    if not found then raise exception 'فاتورة المخزن رقم % مش متاحة للسحب', mid; end if;
  end loop;

  for ln in select * from jsonb_array_elements(p->'lines') loop
    select * into pr from products where id = (ln->>'product_id')::int;
    if not found then raise exception 'صنف مش موجود'; end if;
    insert into invoice_lines(invoice_id, product_id, qty, price, cost)
    values (iid, pr.id, (ln->>'qty')::numeric, (ln->>'price')::numeric, pr.wholesale_price);
    insert into stock_moves(product_id, warehouse_id, qty, ref_type, ref_id, move_date)
    values (pr.id, (select warehouse_id from invoices where id = iid), -(ln->>'qty')::numeric, 'sale', iid, bd);
  end loop;

  ino := nextval('invoice_no_seq');
  update invoices set status = 'approved', invoice_no = ino, biz_date = bd,
                      approved_by = auth.uid(), approved_at = at, approver_name = trim(p->>'approver_name'), approve_uid = cu
   where id = iid;

  update bookings set status = 'invoiced', invoice_id = iid
   where id in (select (x)::bigint from jsonb_array_elements_text(coalesce(p->'booking_ids','[]')) x)
     and status = 'open';

  if paid > 0 then
    insert into customer_payments(customer_id, amount, kind, method, invoice_id, account_id, notes, pay_date)
    values ((p->>'customer_id')::int, paid, 'payment', coalesce(nullif(p->>'pay_method',''), 'cash'), iid, nullif(p->>'pay_account','')::int,
            'دفع مع فاتورة رقم ' || ino, bd);
  end if;

  if cu is not null then
    insert into audit_log(user_id, user_name, table_name, row_id, action, new_data)
    values (auth.uid(), (select full_name from profiles where id = auth.uid()), 'invoices', iid::text, 'OFFLINE_APPROVE',
            jsonb_build_object('offline_at', at, 'uploaded_at', now(), 'invoice_no', ino));
  end if;
  return jsonb_build_object('id', iid, 'invoice_no', ino);
end $$;

