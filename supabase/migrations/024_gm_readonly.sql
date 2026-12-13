-- 024: دور «المدير العام» (gm): يشوف كل حاجة، ومينفعش يعدّل أي حاجة
-- كل جدول عليه RLS بياخد policy قراءة للـ gm بس (مفيش أي policy كتابة، والدوال اللي بتكتب بتطلب require_role من غيره).
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('manager','accountant','warehouse','bookings','crm','reviewer','gm'));

do $$
declare t record;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity and c.relname not in ('app_secrets') loop
    execute format('drop policy if exists gm_read on public.%I', t.relname);
    execute format('create policy gm_read on public.%I for select to authenticated using (public.has_role(''gm''))', t.relname);
    execute format('grant select on public.%I to authenticated', t.relname);
  end loop;
end $$;

-- الأرصدة: الـ views دي فيها شرط دور، فبنضيف gm (نفس التعريف الحالي بالظبط)
create or replace view public.v_customer_balance with (security_invoker = true) as  SELECT id AS customer_id,
    name,
    ((opening_balance + COALESCE(( SELECT sum(t.total) AS sum
           FROM (invoices i
             JOIN v_invoice_totals t ON ((t.id = i.id)))
          WHERE ((i.customer_id = c.id) AND (i.status = 'approved'::text))), (0)::numeric)) - COALESCE(( SELECT sum(p.amount) AS sum
           FROM customer_payments p
          WHERE ((p.customer_id = c.id) AND (p.status = 'posted'::text))), (0)::numeric)) AS balance
   FROM customers c
  WHERE has_role(VARIADIC ARRAY['manager'::text, 'accountant'::text, 'gm'::text]);
create or replace view public.v_supplier_balance with (security_invoker = true) as  SELECT id AS supplier_id,
    name,
    (((opening_balance + COALESCE(( SELECT sum((l.qty * l.cost)) AS sum
           FROM (purchases pu
             JOIN purchase_lines l ON ((l.purchase_id = pu.id)))
          WHERE ((pu.supplier_id = s.id) AND (pu.status = 'posted'::text))), (0)::numeric)) - COALESCE(( SELECT sum(pu.discount) AS sum
           FROM purchases pu
          WHERE ((pu.supplier_id = s.id) AND (pu.status = 'posted'::text))), (0)::numeric)) - COALESCE(( SELECT sum(p.amount) AS sum
           FROM supplier_payments p
          WHERE ((p.supplier_id = s.id) AND (p.status = 'posted'::text))), (0)::numeric)) AS balance
   FROM suppliers s
  WHERE has_role(VARIADIC ARRAY['manager'::text, 'accountant'::text, 'gm'::text]);
grant select on public.v_customer_balance, public.v_supplier_balance to authenticated;
