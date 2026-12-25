-- آخر صرف في شاشة المخزون: تسوية الجرد بالسالب مش صرف، فمتتحسبش (كانت بتخفي الأصناف الراكدة)
create or replace view public.v_stock with (security_invoker = true) as
select p.id as product_id, w.id as warehouse_id, p.name, p.company, p.kind, p.sale_price, p.min_qty,
       coalesce(m.on_hand, 0::numeric) as on_hand,
       coalesce(r.reserved, 0::numeric) as reserved,
       coalesce(m.on_hand, 0::numeric) - coalesce(r.reserved, 0::numeric) as available,
       m.last_out
from products p
cross join warehouses w
left join (select product_id, warehouse_id, sum(qty) as on_hand,
                  max(move_date) filter (where qty < 0 and ref_type <> 'adjust') as last_out
           from stock_moves group by product_id, warehouse_id) m on m.product_id = p.id and m.warehouse_id = w.id
left join (select l.product_id, i.warehouse_id, sum(l.qty) as reserved
           from invoice_lines l join invoices i on i.id = l.invoice_id
           where i.status = 'pending' and l.active
           group by l.product_id, i.warehouse_id) r on r.product_id = p.id and r.warehouse_id = w.id
where p.active and w.active;
