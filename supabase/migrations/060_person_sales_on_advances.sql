-- 060: البيع للموظف/السواق بينزل على حساب السلف بتاعه (طلب المستخدم 21/12)
--   العميل المربوط بشخص (059 customers.person_id) سجل مخفي بس عشان الفاتورة محتاجة customer_id:
--   * v_customer_balance بيستبعده (مش بيظهر في أرصدة العملاء ولا إجمالياتهم)
--   * v_person_balance بيزود عليه فواتيره المعتمدة ناقص اللي اتدفع عليها
create or replace view public.v_customer_balance with (security_invoker = true) as
 SELECT c.id AS customer_id, c.name,
    ((c.opening_balance + COALESCE(iv.t, 0::numeric)) - COALESCE(py.t, 0::numeric)) AS balance
   FROM customers c
     LEFT JOIN LATERAL ( SELECT sum(COALESCE(( SELECT sum(l.qty * l.price) FROM invoice_lines l WHERE l.invoice_id = i.id AND l.active), 0::numeric) - i.discount) AS t
           FROM invoices i WHERE i.customer_id = c.id AND i.status = 'approved') iv ON true
     LEFT JOIN LATERAL ( SELECT sum(p.amount) AS t FROM customer_payments p WHERE p.customer_id = c.id AND p.status = 'posted') py ON true
  WHERE c.person_id IS NULL AND has_role(VARIADIC ARRAY['manager'::text, 'accountant'::text, 'gm'::text]);

create or replace view public.v_person_balance with (security_invoker = true) as
 SELECT pe.id AS person_id, pe.name, pe.kind, pe.active,
    pe.opening_balance
    + COALESCE((SELECT sum(pm_side(m.kind)::numeric * m.amount) FROM person_moves m WHERE m.person_id = pe.id AND m.status = 'posted'), 0::numeric)
    + COALESCE((SELECT sum(CASE WHEN v.kind = 'out' THEN v.amount ELSE - v.amount END) FROM cash_vouchers v WHERE v.person_id = pe.id AND v.status = 'posted'), 0::numeric)
    + COALESCE((SELECT sum(COALESCE((SELECT sum(l.qty * l.price) FROM invoice_lines l WHERE l.invoice_id = i.id AND l.active), 0::numeric) - i.discount)
                FROM customers c JOIN invoices i ON i.customer_id = c.id WHERE c.person_id = pe.id AND i.status = 'approved'), 0::numeric)
    - COALESCE((SELECT sum(p.amount) FROM customers c JOIN customer_payments p ON p.customer_id = c.id WHERE c.person_id = pe.id AND p.status = 'posted'), 0::numeric) AS balance,
    GREATEST((SELECT max(m.m_date) FROM person_moves m WHERE m.person_id = pe.id AND m.status = 'posted'),
             (SELECT max(v.v_date) FROM cash_vouchers v WHERE v.person_id = pe.id AND v.status = 'posted'),
             (SELECT max(i.biz_date) FROM customers c JOIN invoices i ON i.customer_id = c.id WHERE c.person_id = pe.id AND i.status = 'approved')) AS last_move
   FROM people pe
  WHERE has_role(VARIADIC ARRAY['manager'::text]) OR (has_role(VARIADIC ARRAY['accountant'::text, 'gm'::text]) AND pe.kind <> 'partner'::text);
