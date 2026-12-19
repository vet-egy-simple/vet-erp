-- 027: لينك الفاتورة للعميل من غير ملفات PDF على السيرفر
-- كل فاتورة معتمدة ليها رمز عشوائي طويل؛ الصفحة العامة بتقرا الفاتورة دي بس بالرمز (من غير تسجيل دخول)، وأي تعديل معتمد بيظهر على طول.
alter table public.invoices add column if not exists share_token text;
create unique index if not exists invoices_share_token on public.invoices(share_token) where share_token is not null;

create or replace function public.invoice_share_tokens(p_ids bigint[]) returns table(id bigint, token text)
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_role('accountant','manager');
  update invoices i set share_token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
   where i.id = any(p_ids) and i.share_token is null and i.status = 'approved';
  return query select i.id, i.share_token from invoices i where i.id = any(p_ids) and i.status = 'approved';
end $$;
revoke all on function public.invoice_share_tokens(bigint[]) from public, anon;
grant execute on function public.invoice_share_tokens(bigint[]) to authenticated;

create or replace function public.get_invoice_by_token(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare i invoices; r jsonb;
begin
  if coalesce(length(p_token), 0) < 40 then return null; end if;
  select * into i from invoices where share_token = p_token and status = 'approved';
  if not found then return null; end if;
  select jsonb_build_object(
    'invoice_no', i.invoice_no, 'biz_date', i.biz_date, 'discount', i.discount, 'notes', i.notes, 'sale_type', i.sale_type,
    'approver_name', i.approver_name,
    'approver_phone', (select p.phone from people p where p.name = i.approver_name and p.phone is not null order by (p.kind = 'accountant') desc limit 1),
    'driver', (select name from people where id = i.driver_id),
    'customer', (select jsonb_build_object('name', c.name, 'phone', c.phone, 'address', c.address) from customers c where c.id = i.customer_id),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('name', pr.name, 'qty', l.qty, 'price', l.price) order by l.id)
                        from invoice_lines l join products pr on pr.id = l.product_id where l.invoice_id = i.id and l.active), '[]'::jsonb),
    'paid', coalesce((select sum(amount) from customer_payments where invoice_id = i.id and status = 'posted'), 0),
    'balance', (select balance from (
        select c.opening_balance
          + coalesce((select sum(t.total) from invoices x join v_invoice_totals t on t.id = x.id where x.customer_id = c.id and x.status = 'approved'), 0)
          - coalesce((select sum(p.amount) from customer_payments p where p.customer_id = c.id and p.status = 'posted'), 0) as balance
        from customers c where c.id = i.customer_id) b)
  ) into r;
  return r;
end $$;
revoke all on function public.get_invoice_by_token(text) from public;
grant execute on function public.get_invoice_by_token(text) to anon, authenticated;
