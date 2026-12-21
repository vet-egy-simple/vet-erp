-- 061: الرصيد السابق لمجموعة فواتير مرة واحدة (للطباعة والـPDF اليومي) — نفس حساب 032 بالظبط، عرض بس.
create or replace function public.invoice_prev_balances(p_ids bigint[])
returns table(id bigint, prev numeric)
language sql stable security definer set search_path = public as $$
  select i.id,
    c.opening_balance
      + coalesce((select sum(t.total) from invoices x join v_invoice_totals t on t.id = x.id
                   where x.customer_id = c.id and x.status = 'approved' and x.id <> i.id
                     and (x.approved_at < i.approved_at or (x.approved_at = i.approved_at and x.id < i.id))), 0)
      - coalesce((select sum(p.amount) from customer_payments p
                   where p.customer_id = c.id and p.status = 'posted' and p.invoice_id is distinct from i.id
                     and p.created_at < i.approved_at), 0)
  from invoices i join customers c on c.id = i.customer_id
  where i.id = any(p_ids) and i.status = 'approved' and i.approved_at is not null
    and has_role(variadic array['manager', 'accountant', 'gm']);
$$;
revoke all on function public.invoice_prev_balances(bigint[]) from public, anon;
grant execute on function public.invoice_prev_balances(bigint[]) to authenticated;
