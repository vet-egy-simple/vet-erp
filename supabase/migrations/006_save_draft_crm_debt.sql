-- 006: حفظ تعديلات فاتورة المحاسب من غير اعتماد + حالة المديونية في CRM (من غير مبالغ)

-- ---------- المحاسب: حفظ الفاتورة كمسودة (تفضل مستنية اعتماد) ----------
-- p = نفس شكل approve_invoice: {id, customer_id, driver_id, discount, notes, lines, merge_ids, booking_ids}
-- مفيش حركة مخزون ولا رقم فاتورة ولا مديونية لحد الاعتماد.
create or replace function public.save_pending_invoice(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare iid bigint; ln jsonb; mid bigint; pr record; st text;
begin
  perform public.require_role('accountant','manager');
  if jsonb_array_length(coalesce(p->'lines','[]')) = 0 then raise exception 'الفاتورة فاضية'; end if;
  if (p->>'customer_id') is null then raise exception 'اختار العميل'; end if;
  iid := (p->>'id')::bigint;

  if iid is not null then
    select status into st from invoices where id = iid for update;
    if st is distinct from 'pending' then raise exception 'الفاتورة دي مش مستنية اعتماد'; end if;
    update invoice_lines set active = false where invoice_id = iid and active;
    update invoices set customer_id = (p->>'customer_id')::int,
                        driver_id = (p->>'driver_id')::int,
                        discount = coalesce((p->>'discount')::numeric, 0),
                        notes = p->>'notes'
     where id = iid;
  else
    insert into invoices(customer_id, driver_id, rep_id, discount, notes, source, status)
    values ((p->>'customer_id')::int, (p->>'driver_id')::int,
            (select rep_id from customers where id = (p->>'customer_id')::int),
            coalesce((p->>'discount')::numeric, 0), p->>'notes', 'accountant', 'pending')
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
    if coalesce((ln->>'qty')::numeric, 0) <= 0 then raise exception 'راجع الكميات'; end if;
    insert into invoice_lines(invoice_id, product_id, qty, price)
    values (iid, pr.id, (ln->>'qty')::numeric, (ln->>'price')::numeric);
  end loop;

  -- الحجوزات اللي اتضافت تتربط بالفاتورة وتخرج من طابور الحجوزات
  update bookings set status = 'invoiced', invoice_id = iid
   where id in (select (x)::bigint from jsonb_array_elements_text(coalesce(p->'booking_ids','[]')) x)
     and status = 'open';

  return jsonb_build_object('id', iid);
end $$;
grant execute on function public.save_pending_invoice(jsonb) to authenticated;

-- ---------- CRM: حالة المديونية بس (خالص / عليه رصيد) من غير أرقام ----------
create or replace function public.crm_debt_status()
returns table(customer_id int, has_debt boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_role('crm','manager','accountant');
  return query
  select c.id,
         (c.opening_balance
          + coalesce((select sum(t.total) from invoices i join v_invoice_totals t on t.id = i.id
                      where i.customer_id = c.id and i.status = 'approved'), 0)
          - coalesce((select sum(amount) from customer_payments p
                      where p.customer_id = c.id and p.status = 'posted'), 0)) > 0.5
    from customers c where c.active;
end $$;
grant execute on function public.crm_debt_status() to authenticated;
