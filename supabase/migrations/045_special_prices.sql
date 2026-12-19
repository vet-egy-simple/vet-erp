-- 045: أسعار خاصة للعملاء (طلب عبدالفتاح 18/12)
-- خيار واحد في الفاتورة (invoices.price_mode) بيحسب السعر أوتوماتيك من بيانات الصنف:
--   k75   = سعر خاص (أحمد خليفة): الشراء + 75% من هامش الربح (البيع − الشراء)
--   cost  = مخزن بني سويف: سعر الشراء
--   qebli = عملاء الصعيد: في الحسابات الشراء + 50% من الهامش، والفاتورة المطبوعة بسعر قائمة قبلي (products.qebli_price)
-- سعر الشراء = products.wholesale_price (آخر سعر شراء معتمد)، والبيع = products.sale_price. التقريب بالقرش.
-- السعر بيتحسب مرة واحدة ويتخزن على بند الفاتورة (price و print_price). لما المحاسب يعتمد فاتورة المخزن أو حد يعدّلها،
-- البند بياخد نفس السعر اللي اتحسب قبل كده لنفس الصنف ونفس النوع (مش بيتحسب تاني بأسعار جديدة).
-- صنف ناقصه سعر شراء/بيع/قبلي: بيتحسب بسعر البيع العادي، والواجهة بتنبّه أمين المخزن يكلم عبدالفتاح (مش بيمنع الحفظ).

alter table public.products  add column if not exists qebli_price numeric(14,2);
alter table public.customers add column if not exists price_mode text;
alter table public.invoices  add column if not exists price_mode text;
alter table public.invoice_lines add column if not exists print_price numeric(14,2);
alter table public.invoice_lines add column if not exists price_mode text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'customers_price_mode_chk') then
    alter table public.customers add constraint customers_price_mode_chk check (price_mode in ('k75','cost','qebli'));
    alter table public.invoices  add constraint invoices_price_mode_chk  check (price_mode in ('k75','cost','qebli'));
  end if;
end $$;

-- السعر الخاص لصنف: (سعر الحسابات، سعر الطباعة أو null لو نفسه)
create or replace function public.special_price(p_mode text, p_product int, out price numeric, out print_price numeric)
language plpgsql stable security definer set search_path = public as $$
declare w numeric; s numeric; qb numeric;
begin
  select wholesale_price, sale_price, qebli_price into w, s, qb from products where id = p_product;
  if p_mode = 'k75' then
    price := case when w > 0 and s > 0 then round(w + 0.75 * (s - w), 2) else s end;
  elsif p_mode = 'cost' then
    price := case when w > 0 then w else s end;
  elsif p_mode = 'qebli' then
    price := case when w > 0 and s > 0 then round(w + 0.5 * (s - w), 2) else s end;
    print_price := coalesce(nullif(qb, 0), s);
  else
    price := s;
  end if;
end $$;

-- بيطبّق نوع السعر على بنود الفاتورة الشغالة (بعد الحفظ/الاعتماد/التعديل في نفس العملية).
-- فاتورة المخزن المسحوبة بتتقفل (merged) وبنودها بتفضل active؛ عشان كده بندوّر كمان في بنودها الشغالة
create or replace function public.apply_price_mode(p_invoice bigint, p_mode text) returns void
language plpgsql security definer set search_path = public as $$
declare l record; o record; sp record; m text := nullif(p_mode, '');
begin
  if m is not null and m not in ('k75','cost','qebli') then raise exception 'نوع سعر غلط'; end if;
  update invoices set price_mode = m where id = p_invoice;
  for l in select * from invoice_lines where invoice_id = p_invoice and active loop
    if m is null then
      update invoice_lines set price_mode = null, print_price = null where id = l.id;
      continue;
    end if;
    select price, print_price into o from invoice_lines x
     where x.product_id = l.product_id and x.price_mode = m and x.id <> l.id
       and ((x.invoice_id = p_invoice and not x.active)
            or x.invoice_id in (select id from invoices where merged_into = p_invoice))
     order by x.id desc limit 1;
    if found then
      update invoice_lines set price = o.price, print_price = o.print_price, price_mode = m where id = l.id;
    else
      sp := public.special_price(m, l.product_id);
      update invoice_lines set price = sp.price, print_price = sp.print_price, price_mode = m where id = l.id;
    end if;
  end loop;
end $$;
revoke all on function public.apply_price_mode(bigint, text) from public, anon, authenticated;

-- نسخ «بسعر» من دوال الحفظ: بتنادي الدالة الأصلية زي ما هي، وبعدها تطبّق نوع السعر
create or replace function public.create_warehouse_invoice2(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare iid bigint;
begin
  iid := public.create_warehouse_invoice(p);
  perform public.apply_price_mode(iid, p->>'price_mode');
  return iid;
end $$;

create or replace function public.update_warehouse_invoice2(p_id bigint, p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare iid bigint;
begin
  iid := public.update_warehouse_invoice(p_id, p);
  perform public.apply_price_mode(iid, p->>'price_mode');
  return iid;
end $$;

create or replace function public.approve_invoice2(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  r := public.approve_invoice(p);
  if coalesce((r->>'dup')::boolean, false) then return r; end if;
  perform public.apply_price_mode((r->>'id')::bigint, p->>'price_mode');
  return r;
end $$;

create or replace function public.edit_sale_invoice2(p_id bigint, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  r := public.edit_sale_invoice(p_id, p);
  perform public.apply_price_mode(p_id, coalesce(p->>'price_mode', (select price_mode from invoices where id = p_id)));
  return r;
end $$;

create or replace function public.save_pending_invoice2(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  r := public.save_pending_invoice(p);
  perform public.apply_price_mode((r->>'id')::bigint, p->>'price_mode');
  return r;
end $$;

-- أسعار كل الأصناف بنوع معين (للشاشات)، ومن غير ما أمين المخزن يشوف سعر الشراء نفسه. missing = البيان الناقص
create or replace function public.special_prices(p_mode text)
returns table(id int, price numeric, print_price numeric, missing text)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_role('warehouse','accountant','manager');
  if p_mode not in ('k75','cost','qebli') then raise exception 'نوع سعر غلط'; end if;
  return query
  select pr.id, sp.price, sp.print_price,
         nullif(concat_ws(' و', case when coalesce(pr.wholesale_price, 0) <= 0 then 'سعر الشراء' end,
                               case when p_mode <> 'cost' and coalesce(pr.sale_price, 0) <= 0 then 'سعر البيع' end,
                               case when p_mode = 'qebli' and coalesce(pr.qebli_price, 0) <= 0 then 'سعر قائمة قبلي' end), '')
    from products pr cross join lateral public.special_price(p_mode, pr.id) sp
   where pr.active;
end $$;
grant execute on function public.special_prices(text), public.save_pending_invoice2(jsonb) to authenticated;

grant execute on function public.create_warehouse_invoice2(jsonb), public.update_warehouse_invoice2(bigint, jsonb),
  public.approve_invoice2(jsonb), public.edit_sale_invoice2(bigint, jsonb) to authenticated;
revoke all on function public.special_price(text, int) from public, anon, authenticated;

-- تحديث أسعار قائمة قبلي (المدير): [{id, price}]، والأصناف اللي مش في الليستة بتتمسح أسعارها لو clear_rest
create or replace function public.set_qebli_prices(p jsonb, p_clear_rest boolean default false) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform public.require_role('manager');
  if p_clear_rest then
    update products set qebli_price = null
     where qebli_price is not null and id not in (select (x->>'id')::int from jsonb_array_elements(p) x);
  end if;
  update products pr set qebli_price = (x->>'price')::numeric
    from jsonb_array_elements(p) x where pr.id = (x->>'id')::int and pr.qebli_price is distinct from (x->>'price')::numeric;
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function public.set_qebli_prices(jsonb, boolean) to authenticated;

-- لينك الفاتورة للعميل: فاتورة الصعيد بتظهر بسعر قبلي ومن غير أرصدة حساب أمان
create or replace function public.get_invoice_by_token(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare i invoices; r jsonb; qb boolean;
begin
  if coalesce(length(p_token), 0) < 40 then return null; end if;
  select * into i from invoices where share_token = p_token and status = 'approved';
  if not found then return null; end if;
  qb := i.price_mode = 'qebli';
  select jsonb_build_object(
    'invoice_no', i.invoice_no, 'biz_date', i.biz_date, 'discount', i.discount, 'notes', i.notes, 'sale_type', i.sale_type,
    'approver_name', i.approver_name,
    'approver_phone', (select p.phone from people p where p.name = i.approver_name and p.phone is not null order by (p.kind = 'accountant') desc limit 1),
    'driver', (select name from people where id = i.driver_id),
    'customer', case when qb and coalesce(trim(i.customer_text), '') <> ''
                     then jsonb_build_object('name', i.customer_text, 'phone', i.customer_phone_text, 'address', i.customer_address_text)
                     else (select jsonb_build_object('name', c.name, 'phone', c.phone, 'address', c.address) from customers c where c.id = i.customer_id) end,
    'lines', coalesce((select jsonb_agg(jsonb_build_object('name', pr.name, 'qty', l.qty,
                         'price', case when qb then coalesce(l.print_price, l.price) else l.price end) order by l.id)
                        from invoice_lines l join products pr on pr.id = l.product_id where l.invoice_id = i.id and l.active), '[]'::jsonb),
    'paid', case when qb then 0 else coalesce((select sum(amount) from customer_payments where invoice_id = i.id and status = 'posted'), 0) end,
    'prev_balance', case when qb then null else (select c.opening_balance
          + coalesce((select sum(t.total) from invoices x join v_invoice_totals t on t.id = x.id
                       where x.customer_id = c.id and x.status = 'approved' and x.id <> i.id
                         and (x.approved_at < i.approved_at or (x.approved_at = i.approved_at and x.id < i.id))), 0)
          - coalesce((select sum(p.amount) from customer_payments p
                       where p.customer_id = c.id and p.status = 'posted' and p.invoice_id is distinct from i.id
                         and p.created_at < i.approved_at), 0)
        from customers c where c.id = i.customer_id) end,
    'balance', case when qb then null else (select balance from (
        select c.opening_balance
          + coalesce((select sum(t.total) from invoices x join v_invoice_totals t on t.id = x.id where x.customer_id = c.id and x.status = 'approved'), 0)
          - coalesce((select sum(p.amount) from customer_payments p where p.customer_id = c.id and p.status = 'posted'), 0) as balance
        from customers c where c.id = i.customer_id) b) end
  ) into r;
  return r;
end $$;
revoke all on function public.get_invoice_by_token(text) from public;
grant execute on function public.get_invoice_by_token(text) to anon, authenticated;
