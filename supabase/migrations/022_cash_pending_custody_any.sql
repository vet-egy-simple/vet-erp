-- 022: النقديات بالمطابقة فاتورة بفاتورة + النقديات المعلّقة مع السواق + عهدة لأي شخص من أي حساب — لازم يتشغل بعد 021
-- الفكرة:
--   المحاسب بيطابق دفتر السواق فاتورة بفاتورة ويكتب كل فاتورة اتدفع منها كام ← يتسجل تحصيل على العميل مربوط بالفاتورة
--   (يتعلّم في ذمته إنه دفع) والفلوس تدخل «عهدة السواق» = نقدية معلّقة معاه، لحد ما يسلّمها ← «استلام النقدية» يحوّلها للخزنة.
--   لو السواق سلّم على طول، المحاسب يختار الخزنة مباشرة وتتعلّم «اتسلمت».

-- 1) نوع «أخرى» للأشخاص (موظفين مش متسجلين، قسم المشتريات...) عشان العهدة تتصرف لأي حد
alter table public.people drop constraint if exists people_kind_check;
alter table public.people add constraint people_kind_check check (kind in ('driver','rep','accountant','employee','other'));

-- 2) تسليم النقدية
alter table public.driver_cash add column if not exists delivery_id bigint references public.account_transfers(id);
alter table public.driver_cash add column if not exists delivered_at timestamptz;

-- p: {biz_date, driver_id, account_id (فاضي = تفضل معلّقة مع السواق), notes,
--     payments:[{customer_id, invoice_id, amount, notes}], expenses:[{item_id, amount, vehicle_id, notes}]}
create or replace function public.post_driver_cash(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d date := coalesce((p->>'biz_date')::date, cairo_today()); drv int := (p->>'driver_id')::int; acc int := nullif(p->>'account_id', '')::int;
  cid bigint; x jsonb; col numeric := 0; sp numeric := 0; nm text; a numeric; inv bigint; pending boolean;
begin
  perform require_role('manager','accountant');
  if is_month_closed(d) then raise exception 'الشهر ده مقفول'; end if;
  select name into nm from people where id = drv;
  if nm is null then raise exception 'اختار السواق'; end if;
  pending := acc is null;
  if pending then acc := custody_account(drv);
  elsif not exists(select 1 from accounts where id = acc and active and kind <> 'custody') then raise exception 'اختار الخزنة اللي الفلوس هتدخلها'; end if;
  if jsonb_array_length(coalesce(p->'payments', '[]')) + jsonb_array_length(coalesce(p->'expenses', '[]')) = 0 then raise exception 'مفيش ولا سطر'; end if;
  insert into driver_cash(biz_date, driver_id, account_id, notes, delivered_at) values (d, drv, acc, nullif(p->>'notes', ''), case when pending then null else now() end) returning id into cid;
  for x in select * from jsonb_array_elements(coalesce(p->'payments', '[]')) loop
    a := (x->>'amount')::numeric; inv := nullif(x->>'invoice_id', '')::bigint;
    if a is null or a <= 0 then raise exception 'مبلغ غلط في التحصيل'; end if;
    if not exists(select 1 from customers where id = (x->>'customer_id')::int) then raise exception 'عميل مش موجود'; end if;
    if inv is not null and not exists(select 1 from invoices where id = inv and customer_id = (x->>'customer_id')::int and status <> 'cancelled') then
      raise exception 'الفاتورة % مش للعميل ده أو اتلغت', inv; end if;
    insert into customer_payments(customer_id, pay_date, amount, kind, collector_id, account_id, notes, cash_id, invoice_id)
    values ((x->>'customer_id')::int, d, a, 'payment', drv, acc, coalesce(nullif(x->>'notes', ''), 'نقدية ' || nm), cid, inv);
    col := col + a;
  end loop;
  for x in select * from jsonb_array_elements(coalesce(p->'expenses', '[]')) loop
    a := (x->>'amount')::numeric;
    if a is null or a <= 0 then raise exception 'مبلغ غلط في المصروفات'; end if;
    insert into expenses(exp_date, item_id, amount, vehicle_id, person_id, account_id, notes, cash_id)
    values (d, (x->>'item_id')::int, a, nullif(x->>'vehicle_id', '')::int, drv, acc, coalesce(nullif(x->>'notes', ''), 'نقدية ' || nm), cid);
    sp := sp + a;
  end loop;
  update driver_cash set collected = col, spent = sp, net = col - sp where id = cid;
  return jsonb_build_object('id', cid, 'collected', col, 'spent', sp, 'net', col - sp, 'pending', pending);
end $$;

create or replace function public.cancel_driver_cash(p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare r driver_cash;
begin
  perform require_role('manager','accountant');
  if coalesce(trim(p_reason), '') = '' then raise exception 'اكتب السبب'; end if;
  select * into r from driver_cash where id = p_id for update;
  if r.id is null or r.status <> 'posted' then raise exception 'النقدية دي مش موجودة أو اتلغت'; end if;
  if r.delivery_id is not null then raise exception 'النقدية دي اتسلمت للخزنة: الغي الاستلام الأول'; end if;
  if is_month_closed(r.biz_date) then raise exception 'الشهر ده مقفول'; end if;
  update customer_payments set status = 'cancelled', cancel_reason = 'إلغاء نقدية: ' || p_reason where cash_id = p_id and status = 'posted';
  update expenses set status = 'cancelled', cancel_reason = 'إلغاء نقدية: ' || p_reason where cash_id = p_id and status = 'posted';
  update driver_cash set status = 'cancelled', cancel_reason = p_reason, cancelled_by = auth.uid(), cancelled_at = now() where id = p_id;
end $$;

-- استلام نقدية معلّقة: السواق سلّم فلوس أيام معيّنة. المبلغ اللي اتسلم فعلًا بيتحوّل لحساب المحاسب،
-- ولو أقل من المطلوب الفرق بيفضل على السواق (في عهدته) لحد ما يسلّمه.
create or replace function public.deliver_driver_cash(p_driver int, p_ids bigint[], p_account int, p_amount numeric, p_date date, p_notes text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare aid int; due numeric; n int; tid bigint; d date := coalesce(p_date, cairo_today()); nm text;
begin
  perform require_role('manager','accountant');
  if is_month_closed(d) then raise exception 'الشهر ده مقفول'; end if;
  select name into nm from people where id = p_driver;
  aid := custody_account(p_driver);
  if not exists(select 1 from accounts where id = p_account and active and kind <> 'custody') then raise exception 'اختار الخزنة اللي استلمت فيها'; end if;
  select count(*), coalesce(sum(net), 0) into n, due from driver_cash
   where id = any(p_ids) and driver_id = p_driver and status = 'posted' and delivery_id is null and account_id = aid;
  if n = 0 or n <> coalesce(array_length(p_ids, 1), 0) then raise exception 'في نقدية من اللي اخترتها اتسلمت أو اتلغت، حدّث الصفحة'; end if;
  if p_amount is null or p_amount < 0 then raise exception 'اكتب المبلغ اللي استلمته'; end if;
  if p_amount > 0 then
    insert into account_transfers(t_date, from_id, to_id, amount, notes)
    values (d, aid, p_account, p_amount, coalesce(nullif(p_notes, ''), 'استلام نقدية ' || nm)) returning id into tid;
  end if;
  update driver_cash set delivery_id = tid, delivered_at = now() where id = any(p_ids);
  return jsonb_build_object('due', due, 'received', p_amount, 'short', due - p_amount, 'transfer_id', tid);
end $$;

-- إلغاء استلام (لو اتسجل غلط): التحويل يتلغي والنقديات ترجع معلّقة
create or replace function public.undo_driver_delivery(p_driver int, p_delivered_at timestamptz, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare tid bigint;
begin
  perform require_role('manager','accountant');
  if coalesce(trim(p_reason), '') = '' then raise exception 'اكتب السبب'; end if;
  select max(delivery_id) into tid from driver_cash where driver_id = p_driver and delivered_at = p_delivered_at and status = 'posted';
  if tid is not null then update account_transfers set status = 'cancelled', cancel_reason = p_reason where id = tid and status = 'posted'; end if;
  update driver_cash set delivery_id = null, delivered_at = null
   where driver_id = p_driver and delivered_at = p_delivered_at and status = 'posted' and account_id = custody_account(p_driver);
end $$;

-- 3) صرف عهدة لأي حد: شخص متسجل أو اسم جديد (بيتسجل «أخرى»)، ومن أي حساب (خزنة، انستاباي حد معيّن، عهدة حد تاني...)
-- p: {person_id | name, amount, from_account, date, notes}
create or replace function public.give_custody_any(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare per int := nullif(p->>'person_id', '')::int; nm text := nullif(trim(p->>'name'), ''); a numeric := (p->>'amount')::numeric;
  f int := (p->>'from_account')::int; d date := coalesce(nullif(p->>'date', '')::date, cairo_today()); aid int; tid bigint;
begin
  perform require_role('manager','accountant');
  if a is null or a <= 0 then raise exception 'اكتب المبلغ'; end if;
  if is_month_closed(d) then raise exception 'الشهر ده مقفول'; end if;
  if per is null then
    if nm is null then raise exception 'اختار الشخص أو اكتب اسمه'; end if;
    select id into per from people where trim(name) = nm order by active desc, id limit 1;
    if per is null then insert into people(kind, name) values ('other', nm) returning id into per; end if;
  end if;
  aid := custody_account(per);
  if f is null or f = aid or not exists(select 1 from accounts where id = f and active) then raise exception 'اختار الفلوس طالعة من أنهي حساب'; end if;
  insert into account_transfers(t_date, from_id, to_id, amount, notes) values (d, f, aid, a, coalesce(nullif(p->>'notes', ''), 'صرف عهدة')) returning id into tid;
  return jsonb_build_object('person_id', per, 'account_id', aid, 'transfer_id', tid);
end $$;

grant execute on function public.post_driver_cash(jsonb), public.cancel_driver_cash(bigint, text),
  public.deliver_driver_cash(int, bigint[], int, numeric, date, text), public.undo_driver_delivery(int, timestamptz, text),
  public.give_custody_any(jsonb) to authenticated;

-- 4) فاتورة بيع عليها سواق: «المدفوع» المكتوب مع الفاتورة مبيتسجلش تحصيل، بيتعلّق كمبلغ متوقع على نقدية السواق
--    ومديونية العميل مبتنقصش إلا لما المحاسب يطابق بالليل ويأكد في «النقديات».
alter table public.invoices add column if not exists driver_paid numeric(14,2) not null default 0;
create or replace function public.set_driver_paid(p_id bigint, p_amount numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_role('manager','accountant');
  if p_amount is null or p_amount < 0 then raise exception 'المبلغ غلط'; end if;
  update invoices set driver_paid = p_amount where id = p_id and driver_id is not null and status <> 'cancelled';
end $$;
grant execute on function public.set_driver_paid(bigint, numeric) to authenticated;
