-- 023: تعديل فاتورة بيع معتمدة أو فاتورة شراء (سعر/كمية/حذف صنف/إضافة صنف/خصم) بسبب، من غير مسح
-- البيع: السطور القديمة بتتقفل (active=false) والجديدة بتتسجل، والمخزون بيتظبط بالفرق، والمديونية بتتحسب لوحدها من السطور.
-- الشراء: الكمية والسعر بيتعدلوا في مكانهم (سجل التعديلات بيحفظ القديم والجديد) والمخزون بيتظبط بالفرق.
-- كل تعديل بيتسجل في invoice_edits: قديم/جديد/السبب/مين/إمتى. ممنوع لو الشهر مقفول.

create table if not exists public.invoice_edits (
  id bigserial primary key,
  kind text not null check (kind in ('sale','purchase')),
  doc_id bigint not null,
  reason text not null,
  old_data jsonb, new_data jsonb,
  old_total numeric(14,2), new_total numeric(14,2),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists invoice_edits_doc on public.invoice_edits(kind, doc_id);
do $$
begin
  drop trigger if exists invoice_edits_nodelete on public.invoice_edits;
  create trigger invoice_edits_nodelete before delete or update on public.invoice_edits for each row execute function public.no_delete();
end $$;
alter table public.invoice_edits enable row level security;
grant select on public.invoice_edits to authenticated;
drop policy if exists r_iedits on public.invoice_edits;
create policy r_iedits on public.invoice_edits for select to authenticated using (public.has_role('manager','accountant'));

-- p: {reason, discount, lines:[{product_id, qty, price}]}  (السطور كلها بعد التعديل)
create or replace function public.edit_sale_invoice(p_id bigint, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare inv invoices; ln jsonb; pr record; r record; o jsonb; n jsonb; ot numeric; nt numeric; rsn text := trim(coalesce(p->>'reason', ''));
begin
  perform require_role('manager','accountant');
  if rsn = '' then raise exception 'اكتب سبب التعديل'; end if;
  select * into inv from invoices where id = p_id for update;
  if inv.id is null or inv.status <> 'approved' then raise exception 'التعديل هنا للفواتير المعتمدة بس'; end if;
  if is_month_closed(inv.biz_date) then raise exception 'الشهر ده مقفول، مينفعش تعدّل فواتيره'; end if;
  if jsonb_array_length(coalesce(p->'lines', '[]')) = 0 then raise exception 'الفاتورة مينفعش تبقى فاضية، لو عاوز تلغيها استخدم «إلغاء»'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('product_id', product_id, 'qty', qty, 'price', price) order by id), '[]'), coalesce(sum(qty * price), 0) - inv.discount
    into o, ot from invoice_lines where invoice_id = p_id and active;
  -- رجّع المخزون القديم وسجّل الجديد بالفرق لكل صنف
  create temp table if not exists _ed(product_id int, oq numeric, nq numeric) on commit drop; truncate _ed;
  insert into _ed select product_id, sum(qty), 0 from invoice_lines where invoice_id = p_id and active group by product_id;
  update invoice_lines set active = false where invoice_id = p_id and active;
  for ln in select * from jsonb_array_elements(p->'lines') loop
    select * into pr from products where id = (ln->>'product_id')::int;
    if not found then raise exception 'صنف مش موجود'; end if;
    if coalesce((ln->>'qty')::numeric, 0) <= 0 or coalesce((ln->>'price')::numeric, -1) < 0 then raise exception 'راجع الكمية والسعر في %', pr.name; end if;
    insert into invoice_lines(invoice_id, product_id, qty, price, cost) values (p_id, pr.id, (ln->>'qty')::numeric, (ln->>'price')::numeric, pr.wholesale_price);
    if exists(select 1 from _ed where product_id = pr.id) then update _ed set nq = nq + (ln->>'qty')::numeric where product_id = pr.id;
    else insert into _ed values (pr.id, 0, (ln->>'qty')::numeric); end if;
  end loop;
  for r in select * from _ed where nq <> oq loop
    insert into stock_moves(product_id, warehouse_id, qty, ref_type, ref_id, move_date, note)
    values (r.product_id, inv.warehouse_id, r.oq - r.nq, 'sale', p_id, cairo_today(), 'تعديل فاتورة: ' || rsn);
  end loop;
  update invoices set discount = coalesce((p->>'discount')::numeric, discount) where id = p_id;
  select jsonb_agg(jsonb_build_object('product_id', product_id, 'qty', qty, 'price', price) order by id), sum(qty * price) - (select discount from invoices where id = p_id)
    into n, nt from invoice_lines where invoice_id = p_id and active;
  insert into invoice_edits(kind, doc_id, reason, old_data, new_data, old_total, new_total)
  values ('sale', p_id, rsn, jsonb_build_object('lines', o, 'discount', inv.discount), jsonb_build_object('lines', n, 'discount', (select discount from invoices where id = p_id)), ot, nt);
  return jsonb_build_object('old_total', ot, 'new_total', nt);
end $$;

-- p: {reason, discount, lines:[{id, qty, cost}]}  (تعديل كمية وسعر السطور الموجودة)
create or replace function public.edit_purchase(p_id bigint, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pu purchases; ln jsonb; l purchase_lines; pr record; o jsonb; n jsonb; ot numeric; nt numeric; q numeric; c numeric; rsn text := trim(coalesce(p->>'reason', ''));
begin
  perform require_role('manager','accountant');
  if rsn = '' then raise exception 'اكتب سبب التعديل'; end if;
  select * into pu from purchases where id = p_id for update;
  if pu.id is null or pu.status <> 'posted' then raise exception 'فاتورة الشراء دي مش موجودة أو اتلغت'; end if;
  if is_month_closed(pu.purchase_date) then raise exception 'الشهر ده مقفول، مينفعش تعدّل فواتيره'; end if;
  select jsonb_agg(jsonb_build_object('id', id, 'product_id', product_id, 'qty', qty, 'cost', cost) order by id), sum(qty * cost) - coalesce(pu.discount, 0)
    into o, ot from purchase_lines where purchase_id = p_id;
  for ln in select * from jsonb_array_elements(coalesce(p->'lines', '[]')) loop
    select * into l from purchase_lines where id = (ln->>'id')::bigint and purchase_id = p_id for update;
    if l.id is null then raise exception 'سطر مش في الفاتورة دي'; end if;
    q := (ln->>'qty')::numeric; c := (ln->>'cost')::numeric;
    if q is null or q <= 0 or c is null or c < 0 then raise exception 'راجع الكمية والسعر'; end if;
    if q <> l.qty then
      insert into stock_moves(product_id, warehouse_id, qty, ref_type, ref_id, move_date, note)
      values (l.product_id, pu.warehouse_id, q - l.qty, 'purchase', p_id, cairo_today(), 'تعديل فاتورة شراء: ' || rsn);
    end if;
    update purchase_lines set qty = q, cost = c where id = l.id;
    if c <> l.cost then
      select * into pr from products where id = l.product_id;
      if pr.kind = 'طيور' then update products set wholesale_price = c where id = pr.id;
      elsif c <> pr.wholesale_price then
        update price_requests set new_price = c, purchase_id = p_id, requested_at = now() where product_id = pr.id and status = 'pending';
        if not found then insert into price_requests(product_id, purchase_id, old_price, new_price) values (pr.id, p_id, pr.wholesale_price, c); end if;
      end if;
    end if;
  end loop;
  if p ? 'discount' then update purchases set discount = coalesce((p->>'discount')::numeric, 0) where id = p_id; end if;
  select jsonb_agg(jsonb_build_object('id', id, 'product_id', product_id, 'qty', qty, 'cost', cost) order by id), sum(qty * cost) - coalesce((select discount from purchases where id = p_id), 0)
    into n, nt from purchase_lines where purchase_id = p_id;
  insert into invoice_edits(kind, doc_id, reason, old_data, new_data, old_total, new_total)
  values ('purchase', p_id, rsn, jsonb_build_object('lines', o, 'discount', pu.discount), jsonb_build_object('lines', n, 'discount', (select discount from purchases where id = p_id)), ot, nt);
  return jsonb_build_object('old_total', ot, 'new_total', nt);
end $$;

grant execute on function public.edit_sale_invoice(bigint, jsonb), public.edit_purchase(bigint, jsonb) to authenticated;
