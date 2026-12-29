-- 081: لينك حساب العميل (لايف، قراءة بس، من غير دخول): f/c.html?t=<رمز>
--   كل عميل ليه لينك ثابت بيوريه حسابه هو بس: اللي عليه، فواتيره بأصنافها، ودفعاته. المحاسب والمدير يعملوه أو يوقفوه.
--   العميل اللي هو كمان مورد: الرصيد بالصافي زي «كشف حساب» في البرنامج.
--   ملحوظات الدفعات والتحويلات مبتطلعش (فيها أسماء عملاء تانيين)، ولا التكلفة ولا اسم الخزنة.
create table if not exists public.customer_links (
  customer_id int primary key references public.customers(id),
  token text not null unique,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.customer_links enable row level security;   -- من غير سياسات: القراءة والكتابة من الدوال بس
revoke all on public.customer_links from anon, authenticated;

create or replace function public.customer_link(p_customer int, p_renew boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  perform public.require_role('manager','accountant');
  if not exists (select 1 from customers where id = p_customer) then raise exception 'العميل مش موجود'; end if;
  perform 1 from customers where id = p_customer for update;   -- ضغطتين مع بعض ميعملوش رمزين
  select token into t from customer_links where customer_id = p_customer and token not like 'revoked-%';
  if t is not null and not coalesce(p_renew, false) then return t; end if;
  t := left(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 48);
  insert into customer_links(customer_id, token) values (p_customer, t)
  on conflict (customer_id) do update set token = excluded.token, created_by = auth.uid(), created_at = now();
  insert into audit_log(user_id, user_name, table_name, row_id, action, new_data)
  values (auth.uid(), (select full_name from profiles where id = auth.uid()), 'customers', p_customer::text, case when p_renew then 'RENEW_LINK' else 'NEW_LINK' end, jsonb_build_object('name', (select name from customers where id = p_customer)));
  return t;
end $$;

create or replace function public.revoke_customer_link(p_customer int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_role('manager','accountant');
  -- مفيش مسح: الرمز بيتبدل برمز محدش يعرفه ومش بيفتح
  update customer_links set token = 'revoked-' || gen_random_uuid()::text, created_by = auth.uid(), created_at = now() where customer_id = p_customer;
  insert into audit_log(user_id, user_name, table_name, row_id, action, new_data)
  values (auth.uid(), (select full_name from profiles where id = auth.uid()), 'customers', p_customer::text, 'REVOKE_LINK', jsonb_build_object('name', (select name from customers where id = p_customer)));
end $$;

-- كل حركات حساب العميل: amt موجب = بيزوّد اللي عليه، سالب = بيقلله
create or replace function public.customer_moves(p_customer int)
returns table(d date, at timestamptz, k text, no text, amt numeric, ref bigint)
language sql stable security definer set search_path = public as $$
  with c as (select id, supplier_id from customers where id = p_customer)
  select i.biz_date, coalesce(i.approved_at, i.created_at), 'inv', i.invoice_no::text, t.total, i.id
    from c join invoices i on i.customer_id = c.id and i.status = 'approved' join v_invoice_totals t on t.id = i.id
  union all
  select p.pay_date, p.created_at,
         case when p.kind = 'charge' then 'charge' when p.kind = 'discount' then 'disc' when p.party_xfer_id is not null then 'xfer' when p.amount < 0 then 'refund' else 'pay' end,
         (select x.invoice_no::text from invoices x where x.id = p.invoice_id), -p.amount, p.id
    from c join customer_payments p on p.customer_id = c.id and p.status = 'posted'
  union all
  select u.purchase_date, u.created_at, case when u.is_return then 'buyret' else 'buy' end, nullif(u.supplier_invoice_no, ''),
         -((case when u.is_return then -1 else 1 end) * coalesce((select sum(l.qty * l.cost) from purchase_lines l where l.purchase_id = u.id), 0) - u.discount), u.id
    from c join purchases u on u.supplier_id = c.supplier_id and u.status = 'posted'
  union all
  select p.pay_date, p.created_at, case when p.party_xfer_id is not null then 'xfer' when p.amount < 0 then 'pay' else 'spay' end, null, p.amount, p.id
    from c join supplier_payments p on p.supplier_id = c.supplier_id and p.status = 'posted'
  union all
  select e.exp_date, e.created_at, 'serv', null, -e.amount, e.id from c join expenses e on e.supplier_id = c.supplier_id and e.status = 'posted'
  union all
  select f.log_date, f.created_at, 'serv', null, -f.amount, f.id from c join fuel_logs f on f.supplier_id = c.supplier_id and f.status = 'open'
$$;

create or replace function public.public_customer_account(p_token text, p_days int default 90, p_ver text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c customers; d1 date; op numeric; bal numeric; r jsonb; v text;
begin
  if coalesce(p_token, '') !~ '^[a-f0-9]{48}$' then return null; end if;
  select cu.* into c from customer_links l join customers cu on cu.id = l.customer_id where l.token = p_token;
  if not found then return null; end if;
  d1 := cairo_today() - least(greatest(coalesce(p_days, 90), 1), 1500);
  op := coalesce(c.opening_balance, 0) - coalesce((select opening_balance from suppliers where id = c.supplier_id), 0);
  select op + coalesce(sum(m.amt), 0), op + coalesce(sum(m.amt) filter (where m.d < d1), 0) into bal, op from customer_moves(c.id) m;
  select jsonb_build_object('name', c.name, 'from', d1, 'opening', op, 'balance', bal,
    'older', exists (select 1 from customer_moves(c.id) m where m.d < d1),
    'last_pay', (select jsonb_build_object('d', m.d, 'amt', -m.amt) from customer_moves(c.id) m where m.k = 'pay' and m.amt < 0 order by m.d desc, m.at desc limit 1),
    'acc', (select jsonb_build_object('name', p.name, 'phone', p.phone) from invoices i join people p on p.name = i.approver_name and coalesce(p.phone, '') <> '' and p.active
             where i.customer_id = c.id and i.status = 'approved' order by i.approved_at desc nulls last limit 1),
    'moves', coalesce((select jsonb_agg(jsonb_build_object('d', m.d, 'at', m.at, 'k', m.k, 'no', m.no, 'amt', m.amt,
        'note', case when m.k = 'charge' then (select notes from customer_payments where id = m.ref) end,
        'for', case when m.k = 'inv' then (select nullif(trim(customer_text), '') from invoices where id = m.ref and price_mode = 'qebli') end,
        'disc', case when m.k = 'inv' then (select nullif(discount, 0) from invoices where id = m.ref) when m.k = 'buy' then (select nullif(discount, 0) from purchases where id = m.ref) end,
        'lines', case when m.k = 'inv' then (select jsonb_agg(jsonb_build_object('n', pr.name, 'q', l.qty, 'p', l.price) order by l.id) from invoice_lines l join products pr on pr.id = l.product_id where l.invoice_id = m.ref and l.active)
                      when m.k in ('buy','buyret') then (select jsonb_agg(jsonb_build_object('n', pr.name, 'q', l.qty, 'p', l.cost) order by l.id) from purchase_lines l join products pr on pr.id = l.product_id where l.purchase_id = m.ref and l.qty <> 0) end)
        order by m.d, m.at) from customer_moves(c.id) m where m.d >= d1), '[]'::jsonb)) into r;
  v := md5(r::text);
  -- مفيش جديد: نرد برد صغير عشان النت
  if v = p_ver then return jsonb_build_object('v', v, 'same', true, 'now', now()); end if;
  return r || jsonb_build_object('v', v, 'now', now());
end $$;

revoke all on function public.customer_link(int, boolean), public.revoke_customer_link(int), public.customer_moves(int) from public, anon, authenticated;
grant execute on function public.customer_link(int, boolean), public.revoke_customer_link(int) to authenticated;
revoke all on function public.public_customer_account(text, int, text) from public;
grant execute on function public.public_customer_account(text, int, text) to anon, authenticated;

-- فاتورة «قبلي» متسجلة على حساب أمان بس لينكها بيروح لعميل تاني: مينفعش يفتح منها كشف حساب أمان
do $$ declare d text; begin
  d := pg_get_functiondef('public.get_statement_by_token(text,date,date)'::regprocedure);
  if d not like '%qebli%' then
    d := replace(d, 'if not found or i.customer_id is null then return null; end if;', 'if not found or i.customer_id is null or i.price_mode = ''qebli'' then return null; end if;');
    if d not like '%qebli%' then raise exception 'get_statement_by_token اتغيرت'; end if;
    execute d;
  end if;
end $$;
