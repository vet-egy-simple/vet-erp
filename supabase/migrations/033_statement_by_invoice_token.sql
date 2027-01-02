-- 033: زرار «كشف حسابي» في صفحة لينك الفاتورة.
-- بيستخدم نفس رمز الفاتورة: يعرض حساب نفس العميل بس (قراءة بس). لو لينك الفاتورة اتلغى، الكشف بيتقفل معاه.
-- مفيش أي تغيير في الحسابات: نفس طريقة v_customer_balance (رصيد افتتاحي + الفواتير المعتمدة − الدفعات).
create or replace function public.get_statement_by_token(p_token text, p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare i invoices; c customers; d1 date; d2 date; r jsonb;
begin
  if coalesce(length(p_token), 0) < 40 then return null; end if;
  select * into i from invoices where share_token = p_token and status = 'approved';
  if not found or i.customer_id is null then return null; end if;
  select * into c from customers where id = i.customer_id;
  d2 := least(coalesce(p_to, cairo_today()), cairo_today());
  d1 := coalesce(p_from, d2 - 30);
  if d1 > d2 then d1 := d2; end if;
  if d2 - d1 > 400 then d1 := d2 - 400; end if;   -- حد أقصى سنة وشوية في المرة
  select jsonb_build_object(
    'customer', jsonb_build_object('name', c.name, 'phone', c.phone),
    'from', d1, 'to', d2,
    'opening', c.opening_balance
       + coalesce((select sum(t.total) from invoices x join v_invoice_totals t on t.id = x.id
                    where x.customer_id = c.id and x.status = 'approved' and x.biz_date < d1), 0)
       - coalesce((select sum(p.amount) from customer_payments p
                    where p.customer_id = c.id and p.status = 'posted' and p.pay_date < d1), 0),
    'balance', c.opening_balance
       + coalesce((select sum(t.total) from invoices x join v_invoice_totals t on t.id = x.id
                    where x.customer_id = c.id and x.status = 'approved'), 0)
       - coalesce((select sum(p.amount) from customer_payments p where p.customer_id = c.id and p.status = 'posted'), 0),
    'invoices', coalesce((select jsonb_agg(jsonb_build_object('no', x.invoice_no, 'date', x.biz_date, 'at', x.approved_at, 'total', t.total, 'discount', x.discount,
                    'lines', (select jsonb_agg(jsonb_build_object('name', pr.name, 'qty', l.qty, 'price', l.price) order by l.id)
                                from invoice_lines l join products pr on pr.id = l.product_id where l.invoice_id = x.id and l.active))
                    order by x.biz_date, x.approved_at)
                  from invoices x join v_invoice_totals t on t.id = x.id
                 where x.customer_id = c.id and x.status = 'approved' and x.biz_date between d1 and d2), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('date', p.pay_date, 'at', p.created_at, 'amount', p.amount, 'kind', p.kind,
                    'inv', (select invoice_no from invoices where id = p.invoice_id)) order by p.pay_date, p.created_at)
                  from customer_payments p
                 where p.customer_id = c.id and p.status = 'posted' and p.pay_date between d1 and d2), '[]'::jsonb)
  ) into r;
  return r;
end $$;
revoke all on function public.get_statement_by_token(text, date, date) from public;
grant execute on function public.get_statement_by_token(text, date, date) to anon, authenticated;
