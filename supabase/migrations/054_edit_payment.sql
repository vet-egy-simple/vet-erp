-- 054: تعديل تحصيل/سداد/مصروف بدل ما يتلغي ويتعمل من جديد (طلب المستخدم 20/12).
-- المبلغ والتاريخ والحساب (الخزنة/المحفظة) والطرف والملاحظة. بسبب إجباري، وكل تعديل بيتسجل في invoice_edits (قديم/جديد/مين/إمتى).
-- الأرصدة والخزن بتتحسب من الجداول نفسها، فبتتظبط لوحدها. ممنوع لو الشهر مقفول (القديم أو الجديد).
-- مش بيتعدل من هنا: التحويل بين طرفين (ت.ط) والدفع المربوط بفاتورة (يتعدل من الفاتورة).
alter table public.invoice_edits drop constraint if exists invoice_edits_kind_check;
alter table public.invoice_edits add constraint invoice_edits_kind_check check (kind in ('sale','purchase','customer','supplier','expense'));

create or replace function public.edit_payment(p_table text, p_id bigint, p jsonb, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare o jsonb; n jsonb; a numeric := abs(nullif(p->>'amount','')::numeric); d date := nullif(p->>'date','')::date;
  acc int := nullif(p->>'account_id','')::int; pty int := nullif(p->>'party_id','')::int; nt text := nullif(trim(p->>'notes'),'');
  k text; m text; sg numeric;
begin
  perform require_role('accountant','manager');
  if coalesce(trim(p_reason),'') = '' then raise exception 'لازم تكتب سبب التعديل'; end if;
  if coalesce(a, 0) <= 0 then raise exception 'اكتب المبلغ'; end if;
  if d is null then raise exception 'اكتب التاريخ'; end if;
  if is_month_closed(d) then raise exception 'الشهر ده مقفول'; end if;
  if acc is not null then
    select kind into k from accounts where id = acc and active; if k is null then raise exception 'الحساب مش موجود'; end if;
    m := case k when 'wallet' then 'wallet' when 'bank' then 'transfer' else 'cash' end;
  end if;

  if p_table = 'customer' then
    select to_jsonb(x) into o from customer_payments x where id = p_id;
    if o is null or o->>'status' <> 'posted' then raise exception 'الحركة مش موجودة أو ملغية'; end if;
    if o->>'party_xfer_id' is not null then raise exception 'ده تحويل بين طرفين: الغيه واعمله من جديد'; end if;
    if o->>'invoice_id' is not null then raise exception 'الدفع ده مربوط بفاتورة: عدّله من الفاتورة'; end if;
    if is_month_closed((o->>'pay_date')::date) then raise exception 'الشهر ده مقفول'; end if;
    if pty is not null and not exists(select 1 from customers where id = pty) then raise exception 'العميل مش موجود'; end if;
    sg := case when (o->>'amount')::numeric < 0 then -1 else 1 end;
    update customer_payments set amount = sg * a, pay_date = d, notes = nt, customer_id = coalesce(pty, customer_id),
      account_id = case when kind = 'payment' then coalesce(acc, account_id) end, method = case when kind = 'payment' and acc is not null then m else method end
    where id = p_id;
    select to_jsonb(x) into n from customer_payments x where id = p_id;
  elsif p_table = 'supplier' then
    select to_jsonb(x) into o from supplier_payments x where id = p_id;
    if o is null or o->>'status' <> 'posted' then raise exception 'الحركة مش موجودة أو ملغية'; end if;
    if o->>'party_xfer_id' is not null then raise exception 'ده تحويل بين طرفين: الغيه واعمله من جديد'; end if;
    if o->>'purchase_id' is not null then raise exception 'السداد ده مربوط بفاتورة شراء: عدّله من الفاتورة'; end if;
    if is_month_closed((o->>'pay_date')::date) then raise exception 'الشهر ده مقفول'; end if;
    if pty is not null and not exists(select 1 from suppliers where id = pty) then raise exception 'المورد مش موجود'; end if;
    sg := case when (o->>'amount')::numeric < 0 then -1 else 1 end;
    update supplier_payments set amount = sg * a, pay_date = d, notes = nt, supplier_id = coalesce(pty, supplier_id),
      account_id = coalesce(acc, account_id), method = coalesce(m, method)
    where id = p_id;
    select to_jsonb(x) into n from supplier_payments x where id = p_id;
  elsif p_table = 'expense' then
    select to_jsonb(x) into o from expenses x where id = p_id;
    if o is null or o->>'status' <> 'posted' then raise exception 'الحركة مش موجودة أو ملغية'; end if;
    if o->>'party_xfer_id' is not null then raise exception 'ده تحويل بين طرفين: الغيه واعمله من جديد'; end if;
    if is_month_closed((o->>'exp_date')::date) then raise exception 'الشهر ده مقفول'; end if;
    update expenses set amount = a, exp_date = d, notes = nt,
      account_id = case when supplier_id is null then coalesce(acc, account_id) end, method = case when supplier_id is null and acc is not null then m else method end
    where id = p_id;
    select to_jsonb(x) into n from expenses x where id = p_id;
  else raise exception 'نوع غير معروف';
  end if;
  insert into invoice_edits(kind, doc_id, reason, old_data, new_data, old_total, new_total)
  values (p_table, p_id, trim(p_reason), o, n, abs((o->>'amount')::numeric), a);
end $$;
revoke all on function public.edit_payment(text, bigint, jsonb, text) from public, anon;
grant execute on function public.edit_payment(text, bigint, jsonb, text) to authenticated;
