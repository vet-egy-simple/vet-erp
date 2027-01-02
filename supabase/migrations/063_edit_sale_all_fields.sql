-- 063: تعديل كل بيانات فاتورة البيع المعتمدة من شاشة واحدة (طلب المستخدم 22/12).
-- دالة جديدة edit_sale_invoice3 فوق edit_sale_invoice2 (الأصناف/الأسعار/الخصم/المخزون زي ما هم)، وبتزود:
-- العميل، المندوب، التاريخ، الملاحظات، والمدفوع (مع الحساب). كله في عملية واحدة: يا كله يتحفظ يا ولا حاجة.
-- مفيش تغيير في الجداول ولا في الدوال القديمة. القديم/الجديد بيتسجل في invoice_edits.
create or replace function public.edit_sale_invoice3(p_id bigint, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare inv invoices; r jsonb; rsn text := trim(coalesce(p->>'reason', ''));
  nc int; nd int; nb date; nn text; op numeric; oacc int; opd date; np numeric; nacc int; ino text; pay_changed boolean := false; x record;
begin
  perform require_role('manager','accountant');
  if rsn = '' then raise exception 'اكتب سبب التعديل'; end if;
  select * into inv from invoices where id = p_id for update;
  if inv.id is null or inv.status <> 'approved' then raise exception 'التعديل هنا للفواتير المعتمدة بس'; end if;
  if is_month_closed(inv.biz_date) then raise exception 'الشهر ده مقفول، مينفعش تعدّل فواتيره'; end if;
  nc := case when p ? 'customer_id' then nullif(p->>'customer_id', '')::int else inv.customer_id end;
  nd := case when p ? 'driver_id' then nullif(p->>'driver_id', '')::int else inv.driver_id end;
  nb := case when p ? 'biz_date' then nullif(p->>'biz_date', '')::date else inv.biz_date end;
  nn := case when p ? 'notes' then nullif(trim(p->>'notes'), '') else inv.notes end;
  ino := coalesce(inv.invoice_no::text, '#' || p_id);

  if nc is distinct from inv.customer_id then
    if not exists (select 1 from customers where id = nc) then raise exception 'اختار العميل'; end if;
    if exists (select 1 from customer_payments where invoice_id = p_id and status = 'posted' and party_xfer_id is not null) then
      raise exception 'في تحويل بين طرفين مربوط بالفاتورة دي، الغيه الأول قبل تغيير العميل'; end if;
  end if;
  if nd is not null and nd is distinct from inv.driver_id and not exists (select 1 from people where id = nd) then raise exception 'المندوب مش موجود'; end if;
  if nb is null or nb > cairo_today() then raise exception 'راجع تاريخ الفاتورة'; end if;
  if nb is distinct from inv.biz_date and is_month_closed(nb) then raise exception 'الشهر بتاع يوم % مقفول', nb; end if;
  -- نقل الفاتورة ليوم أو مندوب تاني بيغيّر ورقتين: الاتنين لازم يكونوا مفتوحين
  if nb is distinct from inv.biz_date or nd is distinct from inv.driver_id then
    for x in select d, v from (values (inv.biz_date, inv.driver_id), (nb, nd)) t(d, v) loop
      if exists (select 1 from day_closes where biz_date = x.d and status = 'closed') then raise exception 'يوم % متقفل من «تقفيل اليوم»، افتحه الأول', x.d; end if;
      if x.v is not null and driver_day_closed(x.d, x.v) then raise exception 'يوم % متقفل للمندوب %، افتحه الأول', x.d, (select name from people where id = x.v); end if;
    end loop;
  end if;

  update invoices set customer_id = nc, driver_id = nd, biz_date = nb, notes = nn,
         rep_id = case when nc is distinct from inv.customer_id then (select rep_id from customers where id = nc) else rep_id end,
         -- لينك الفاتورة القديم اتبعت للعميل القديم: يتلغي عشان ميشوفش حساب الجديد
         share_token = case when nc is distinct from inv.customer_id then null else share_token end,
         wa_sent_at = case when nc is distinct from inv.customer_id then null else wa_sent_at end,
         wa_sent_by = case when nc is distinct from inv.customer_id then null else wa_sent_by end
   where id = p_id;
  if nb is distinct from inv.biz_date then
    update stock_moves set move_date = nb where ref_type = 'sale' and ref_id = p_id;
    update held_items set biz_date = nb where invoice_id = p_id and status = 'open';
    update customer_payments set pay_date = nb where invoice_id = p_id and status = 'posted' and party_xfer_id is null and pay_date = inv.biz_date;
  end if;
  if nc is distinct from inv.customer_id then
    update customer_payments set customer_id = nc where invoice_id = p_id and status = 'posted';
    update held_items set customer_id = nc where invoice_id = p_id and status = 'open';
  end if;
  if nd is distinct from inv.driver_id then
    if nd is not null then update held_items set driver_id = nd where invoice_id = p_id and status = 'open'; end if;
    update customer_payments set collector_id = nd where invoice_id = p_id and status = 'posted' and collector_id = inv.driver_id;
  end if;

  r := public.edit_sale_invoice2(p_id, p);
  -- الكتاكيت/الطيور بتتطبع بالسعر المكتوب (مش بسعر قائمة)
  update invoice_lines l set print_price = null from products pr
   where pr.id = l.product_id and l.invoice_id = p_id and l.active and pr.kind in ('طيور', 'كتاكيت') and l.print_price is not null;
  if nd is null and inv.driver_id is not null and exists (select 1 from invoice_lines l join products pr on pr.id = l.product_id where l.invoice_id = p_id and l.active and pr.kind = 'طيور') then
    raise exception 'الفاتورة فيها كتاكيت/طيور: اختار المندوب'; end if;

  -- المدفوع: القديم بيتلغي (بيفضل في السجل) ويتسجل واحد جديد بالمبلغ والحساب، فمفيش ازدواج
  select coalesce(sum(amount), 0), (array_agg(account_id order by id desc))[1], max(pay_date) into op, oacc, opd
    from customer_payments where invoice_id = p_id and status = 'posted' and kind = 'payment' and party_xfer_id is null;
  np := op; nacc := oacc;
  if p ? 'paid' then
    if p ? 'old_paid' and abs((p->>'old_paid')::numeric - op) > 0.009 then raise exception 'المدفوع على الفاتورة اتغير من جهاز تاني (بقى %). اقفل النافذة وافتحها تاني', op; end if;
    np := coalesce(nullif(p->>'paid', '')::numeric, 0);
    nacc := coalesce(nullif(p->>'pay_account', '')::int, oacc);
    if np < 0 then raise exception 'المدفوع مينفعش يبقى بالسالب'; end if;
    if nacc is not null and nacc is distinct from oacc and not exists (select 1 from accounts where id = nacc and active) then raise exception 'الحساب مش موجود'; end if;
    if np <> op or (np > 0 and nacc is distinct from oacc) then
      pay_changed := true;
      update customer_payments set status = 'cancelled', cancel_reason = 'تعديل فاتورة: ' || rsn
       where invoice_id = p_id and status = 'posted' and kind = 'payment' and party_xfer_id is null;
      if np > 0 then
        insert into customer_payments(customer_id, amount, kind, method, invoice_id, account_id, collector_id, pay_date, notes)
        values (nc, np, 'payment', 'cash', p_id, nacc, nd, coalesce(opd, nb), 'دفع مع فاتورة رقم ' || ino || ' (معدّل)');
      end if;
    end if;
  end if;

  -- السجل ممنوع تعديله، فبيانات الفاتورة (غير الأصناف) بتتسجل في سطر لوحدها، ولو اتغيرت بس
  if pay_changed or nc is distinct from inv.customer_id or nd is distinct from inv.driver_id or nb is distinct from inv.biz_date
     or coalesce(nn, '') <> coalesce(inv.notes, '') then
    insert into invoice_edits(kind, doc_id, reason, old_data, new_data, old_total, new_total)
    values ('sale', p_id, rsn,
      jsonb_build_object('customer_id', inv.customer_id, 'customer', (select name from customers where id = inv.customer_id), 'driver_id', inv.driver_id,
        'driver', (select name from people where id = inv.driver_id), 'biz_date', inv.biz_date, 'notes', inv.notes, 'paid', op, 'pay_account', oacc),
      jsonb_build_object('customer_id', nc, 'customer', (select name from customers where id = nc), 'driver_id', nd,
        'driver', (select name from people where id = nd), 'biz_date', nb, 'notes', nn, 'paid', np, 'pay_account', nacc),
      (r->>'new_total')::numeric, (r->>'new_total')::numeric);
  end if;
  return r || jsonb_build_object('paid_changed', pay_changed, 'old_paid', op, 'paid', np);
end $$;
revoke all on function public.edit_sale_invoice3(bigint, jsonb) from public, anon;
grant execute on function public.edit_sale_invoice3(bigint, jsonb) to authenticated;
