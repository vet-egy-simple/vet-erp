-- 043: تسريع (16/12/2026). مفيش أي تغيير في البيانات ولا في طريقة الحساب.
-- 1) فهارس للأعمدة اللي البرنامج بيدور بيها (الفواتير والسطور والتحصيلات والحركات)، عشان السرعة متقلش لما الفواتير تكتر (~150/يوم)
create index if not exists invoices_customer_status on invoices(customer_id, status);
create index if not exists invoices_date_status on invoices(biz_date, status);
create index if not exists invoices_driver on invoices(driver_id);
create index if not exists invoices_rep on invoices(rep_id);
create index if not exists invoices_merged_into on invoices(merged_into);
create index if not exists invoice_lines_invoice on invoice_lines(invoice_id);
create index if not exists invoice_lines_product on invoice_lines(product_id);
create index if not exists customer_payments_customer on customer_payments(customer_id, status);
create index if not exists customer_payments_invoice on customer_payments(invoice_id);
create index if not exists customer_payments_account on customer_payments(account_id);
create index if not exists supplier_payments_supplier on supplier_payments(supplier_id);
create index if not exists supplier_payments_account on supplier_payments(account_id);
create index if not exists purchases_supplier on purchases(supplier_id);
create index if not exists purchase_lines_purchase on purchase_lines(purchase_id);
create index if not exists purchase_lines_product on purchase_lines(product_id);
create index if not exists stock_moves_wh_product on stock_moves(warehouse_id, product_id);
create index if not exists expenses_account on expenses(account_id);
create index if not exists expenses_person on expenses(person_id);
create index if not exists expenses_vehicle on expenses(vehicle_id);
create index if not exists expenses_item on expenses(item_id);
create index if not exists person_moves_account on person_moves(account_id);
create index if not exists driver_moves_driver on driver_moves(driver_id);
create index if not exists driver_moves_customer on driver_moves(customer_id);
create index if not exists driver_moves_product on driver_moves(product_id);
create index if not exists driver_cash_driver on driver_cash(driver_id);
create index if not exists account_transfers_from on account_transfers(from_id);
create index if not exists account_transfers_to on account_transfers(to_id);
create index if not exists bookings_customer on bookings(customer_id);
create index if not exists booking_lines_booking on booking_lines(booking_id);
create index if not exists price_requests_product on price_requests(product_id);
create index if not exists customers_rep on customers(rep_id);

-- 2) رصيد العملاء: نفس المعادلة بالظبط (رصيد أول + فواتير معتمدة − تحصيلات مرحّلة)،
--    بس بيحسب فواتير العميل بتاعه بس بدل ما يجمّع كل فواتير الشركة لكل عميل. اتأكدنا إن الناتج مطابق قبل التطبيق.
create or replace view v_customer_balance with (security_invoker = true) as
select c.id as customer_id, c.name,
  c.opening_balance + coalesce(iv.t, 0) - coalesce(py.t, 0) as balance
from customers c
left join lateral (
  select sum(coalesce((select sum(l.qty * l.price) from invoice_lines l where l.invoice_id = i.id and l.active), 0) - i.discount) as t
  from invoices i where i.customer_id = c.id and i.status = 'approved') iv on true
left join lateral (
  select sum(p.amount) as t from customer_payments p where p.customer_id = c.id and p.status = 'posted') py on true
where has_role(variadic array['manager', 'accountant', 'gm']);

-- 3) سياسة قراءة اليوزرات: auth.uid() تتحسب مرة واحدة بدل مرة لكل صف (نفس الصلاحيات)
drop policy if exists profiles_read on profiles;
create policy profiles_read on profiles for select to authenticated
  using (id = (select auth.uid()) or has_role(variadic array['manager', 'accountant', 'crm']));
