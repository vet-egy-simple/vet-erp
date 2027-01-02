-- 038: لينك أرصدة العملاء للمناديب/السواقين (لايف، قراءة بس، من غير دخول). لينك واحد للكل والمدير يقدر يلغيه ويعمل جديد.
--   الصفحة: f/b.html?t=<رمز>. بترجع اسم العميل والخط والرصيد وآخر فاتورة وآخر دفعة بس (مفيش تليفونات ولا أسعار).
create table if not exists public.public_links (
  kind text primary key,
  token text not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.public_links enable row level security;
revoke all on public.public_links from anon, authenticated;
grant select on public.public_links to authenticated;
drop policy if exists r_plinks on public.public_links;
create policy r_plinks on public.public_links for select to authenticated using (public.has_role('manager'));
drop trigger if exists public_links_audit on public.public_links;
create trigger public_links_audit after insert or update on public.public_links for each row execute function public.audit_trigger();

-- المدير: لينك جديد (أي لينك قديم يقف فورًا) أو إلغاء
create or replace function public.renew_balances_link() returns text
language plpgsql security definer set search_path = public as $$
declare t text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  perform public.require_role('manager');
  insert into public_links(kind, token) values ('balances', t)
  on conflict (kind) do update set token = excluded.token, created_by = auth.uid(), created_at = now();
  return t;
end $$;
create or replace function public.revoke_balances_link() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_role('manager');
  update public_links set token = 'revoked-' || replace(gen_random_uuid()::text, '-', ''), created_by = auth.uid(), created_at = now() where kind = 'balances';
end $$;

create or replace function public.public_customer_balances(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(length(p_token), 0) < 40 or not exists (select 1 from public_links where kind = 'balances' and token = p_token) then return null; end if;
  return jsonb_build_object('at', now(), 'rows', coalesce((select jsonb_agg(x order by x.name) from (
    select c.name, coalesce(c.line, '') as line,
      c.opening_balance
      + coalesce((select sum(t.total) from invoices i join v_invoice_totals t on t.id = i.id where i.customer_id = c.id and i.status = 'approved'), 0)
      - coalesce((select sum(p.amount) from customer_payments p where p.customer_id = c.id and p.status = 'posted'), 0) as balance,
      (select max(i.biz_date) from invoices i where i.customer_id = c.id and i.status = 'approved') as last_inv,
      (select max(p.pay_date) from customer_payments p where p.customer_id = c.id and p.status = 'posted' and p.kind = 'payment') as last_pay
    from customers c where c.active) x), '[]'::jsonb));
end $$;
revoke all on function public.public_customer_balances(text) from public;
grant execute on function public.public_customer_balances(text) to anon, authenticated;
revoke all on function public.renew_balances_link(), public.revoke_balances_link() from public, anon;
grant execute on function public.renew_balances_link(), public.revoke_balances_link() to authenticated;
