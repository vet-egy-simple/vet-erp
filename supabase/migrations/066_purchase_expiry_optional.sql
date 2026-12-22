-- 066: تاريخ الصلاحية بقى اختياري في فاتورة الشراء (كان إجباري للأدوية).
-- نفس post_purchase الشغالة بالظبط، من غير شرط «لازم تكتب شهر وسنة الصلاحية». لو التاريخ مكتوب بيتحفظ زي الأول.
create or replace function public.post_purchase(p jsonb)
 returns bigint
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare pid bigint; ln jsonb; pr record; ex date; wid int; paid numeric;
begin
  perform public.require_role('accountant','manager');
  if jsonb_array_length(coalesce(p->'lines','[]')) = 0 then raise exception 'الفاتورة فاضية'; end if;
  paid := coalesce((p->>'paid')::numeric, 0);
  if paid < 0 then raise exception 'المدفوع مينفعش يبقى بالسالب'; end if;
  wid := coalesce((p->>'warehouse_id')::int, 1);
  insert into purchases(supplier_id, warehouse_id, supplier_invoice_no, purchase_date, notes, discount)
  values ((p->>'supplier_id')::int, wid, p->>'supplier_invoice_no',
          coalesce((p->>'purchase_date')::date, cairo_today()), p->>'notes', coalesce((p->>'discount')::numeric, 0))
  returning id into pid;
  for ln in select * from jsonb_array_elements(p->'lines') loop
    select * into pr from products where id = (ln->>'product_id')::int;
    if not found then raise exception 'صنف مش موجود'; end if;
    ex := case when coalesce(ln->>'expiry','') = '' then null
               else to_date(left(ln->>'expiry', 7) || '-01', 'YYYY-MM-DD') end;
    insert into purchase_lines(purchase_id, product_id, qty, cost, expiry, batch)
    values (pid, pr.id, (ln->>'qty')::numeric, (ln->>'cost')::numeric, ex, nullif(ln->>'batch',''));
    insert into stock_moves(product_id, warehouse_id, qty, ref_type, ref_id, expiry, batch, move_date)
    values (pr.id, wid, (ln->>'qty')::numeric, 'purchase', pid, ex, nullif(ln->>'batch',''),
            coalesce((p->>'purchase_date')::date, cairo_today()));
    if pr.kind = 'طيور' then
      -- الكتاكيت والطيور: سعر الشراء بيتحدث على طول (المدير بيحط أسعار بيعها الصبح)
      update products set wholesale_price = (ln->>'cost')::numeric where id = pr.id;
    elsif (ln->>'cost')::numeric <> pr.wholesale_price then
      update price_requests set new_price = (ln->>'cost')::numeric, purchase_id = pid, requested_at = now()
       where product_id = pr.id and status = 'pending';
      if not found then
        insert into price_requests(product_id, purchase_id, old_price, new_price)
        values (pr.id, pid, pr.wholesale_price, (ln->>'cost')::numeric);
      end if;
    end if;
  end loop;
  if paid > 0 then
    insert into supplier_payments(supplier_id, amount, method, purchase_id, account_id, pay_date, notes)
    values ((p->>'supplier_id')::int, paid, coalesce(nullif(p->>'pay_method',''), 'cash'), pid, nullif(p->>'pay_account','')::int,
            coalesce((p->>'purchase_date')::date, cairo_today()), 'دفع مع فاتورة شراء ' || coalesce(p->>'supplier_invoice_no', pid::text));
  end if;
  return pid;
end $function$;
