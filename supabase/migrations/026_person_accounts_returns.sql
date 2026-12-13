-- 026: حسابات الأشخاص (موظفين / سواقين / شركاء): سلف، رد سلف، مسحوبات، نصيب أرباح، عجز، خصم، صرف، مستحق
-- الرصيد = مدين − دائن (موجب = عليه للشركة، سالب = ليه عند الشركة). أي حركة فيها فلوس بتأثر على الحساب (خزنة/محفظة) تلقائي.

alter table public.people drop constraint if exists people_kind_check;
alter table public.people add constraint people_kind_check check (kind in ('driver','rep','accountant','employee','other','partner'));
alter table public.people add column if not exists opening_balance numeric(14,2) not null default 0;

create table if not exists public.person_moves (
  id bigserial primary key,
  person_id int not null references public.people(id),
  m_date date not null default public.cairo_today(),
  kind text not null check (kind in ('advance','repay','withdrawal','profit_share','shortage','deduction','pay_out','due')),
  amount numeric(14,2) not null check (amount > 0),
  account_id int references public.accounts(id),
  statement text,
  notes text,
  status text not null default 'posted' check (status in ('posted','cancelled')),
  cancel_reason text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists person_moves_person on public.person_moves(person_id, m_date);
alter table public.cash_vouchers add column if not exists person_id int references public.people(id);

drop trigger if exists person_moves_audit on public.person_moves;
drop trigger if exists person_moves_nodelete on public.person_moves;
create trigger person_moves_audit after insert or update on public.person_moves for each row execute function public.audit_trigger();
create trigger person_moves_nodelete before delete on public.person_moves for each row execute function public.no_delete();
alter table public.person_moves enable row level security;

-- اتجاه كل نوع: مدين (عليه) ولا دائن (ليه)، وهل الفلوس خارجة من الحساب ولا داخلة
create or replace function public.pm_side(k text) returns int language sql immutable as $$
  select case when k in ('advance','withdrawal','shortage','pay_out') then 1 else -1 end $$;
create or replace function public.pm_cash(k text) returns int language sql immutable as $$
  select case when k in ('advance','withdrawal','pay_out') then -1 when k = 'repay' then 1 else 0 end $$;

-- الشركاء: المدير بس. الباقي: المدير والمحاسب (والمدير العام قراءة من غير الشركاء)
drop policy if exists pm_read on public.person_moves;
create policy pm_read on public.person_moves for select to authenticated using (
  public.has_role('manager') or ((public.has_role('accountant','gm')) and (select kind from public.people where id = person_id) <> 'partner'));
drop policy if exists gm_read on public.person_moves;
grant select on public.person_moves to authenticated;

create or replace function public.add_person_move(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare pk text; k text := p->>'kind'; amt numeric := (p->>'amount')::numeric; acc int := nullif(p->>'account_id','')::int; nid bigint;
begin
  perform public.require_role('accountant','manager');
  select kind into pk from people where id = (p->>'person_id')::int;
  if pk is null then raise exception 'اختار الشخص'; end if;
  if pk = 'partner' and not public.has_role('manager') then raise exception 'حسابات الشركاء للمدير بس'; end if;
  if coalesce(amt, 0) <= 0 then raise exception 'اكتب المبلغ'; end if;
  if public.pm_cash(k) = 0 then acc := null; end if;
  insert into person_moves(person_id, m_date, kind, amount, account_id, statement, notes)
  values ((p->>'person_id')::int, coalesce(nullif(p->>'m_date','')::date, cairo_today()), k, amt, acc, nullif(trim(p->>'statement'),''), nullif(trim(p->>'notes'),''))
  returning id into nid;
  return nid;
end $$;

create or replace function public.cancel_person_move(p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare pk text;
begin
  perform public.require_role('accountant','manager');
  if coalesce(trim(p_reason),'') = '' then raise exception 'لازم تكتب السبب'; end if;
  select pe.kind into pk from person_moves m join people pe on pe.id = m.person_id where m.id = p_id;
  if pk = 'partner' and not public.has_role('manager') then raise exception 'حسابات الشركاء للمدير بس'; end if;
  update person_moves set status = 'cancelled', cancel_reason = trim(p_reason) where id = p_id and status = 'posted';
  if not found then raise exception 'الحركة مش موجودة أو ملغية'; end if;
end $$;
grant execute on function public.add_person_move(jsonb), public.cancel_person_move(bigint, text) to authenticated;

-- رصيد كل شخص: افتتاحي + حركاته + إشعارات الصرف/الاستلام المربوطة باسمه
create or replace view public.v_person_balance with (security_invoker = true) as
select pe.id as person_id, pe.name, pe.kind, pe.active,
  pe.opening_balance
  + coalesce((select sum(public.pm_side(m.kind) * m.amount) from public.person_moves m where m.person_id = pe.id and m.status = 'posted'), 0)
  + coalesce((select sum(case when v.kind = 'out' then v.amount else -v.amount end) from public.cash_vouchers v where v.person_id = pe.id and v.status = 'posted'), 0) as balance,
  greatest((select max(m.m_date) from public.person_moves m where m.person_id = pe.id and m.status = 'posted'),
           (select max(v.v_date) from public.cash_vouchers v where v.person_id = pe.id and v.status = 'posted')) as last_move
from public.people pe
where public.has_role('manager') or (public.has_role('accountant','gm') and pe.kind <> 'partner');
grant select on public.v_person_balance to authenticated;

-- حركات الأشخاص اللي فيها فلوس بتدخل/تخرج من الخزنة أو المحفظة
create or replace view public.v_account_moves with (security_invoker = true) as
 SELECT p.account_id,
    'customer'::text AS src,
    p.id,
    ('ق-'::text || p.id) AS voucher,
    p.pay_date AS v_date,
    c.name AS party,
    (
        CASE
            WHEN (p.cash_id IS NOT NULL) THEN ('نقدية '::text || COALESCE(( SELECT people.name
               FROM people
              WHERE (people.id = p.collector_id)), 'السواق'::text))
            WHEN (p.invoice_id IS NOT NULL) THEN 'دفع مع فاتورة'::text
            ELSE 'تحصيل من عميل'::text
        END ||
        CASE
            WHEN (p.cash_id IS NULL) THEN COALESCE(((' (مع '::text || ( SELECT people.name
               FROM people
              WHERE (people.id = p.collector_id))) || ')'::text), ''::text)
            ELSE ''::text
        END) AS statement,
    p.amount AS amt_in,
    (0)::numeric AS amt_out,
    p.notes,
    p.created_at,
    p.created_by
   FROM (customer_payments p
     JOIN customers c ON ((c.id = p.customer_id)))
  WHERE ((p.status = 'posted'::text) AND (p.kind = 'payment'::text) AND (p.account_id IS NOT NULL))
UNION ALL
 SELECT p.account_id,
    'supplier'::text AS src,
    p.id,
    ('ص-'::text || p.id) AS voucher,
    p.pay_date AS v_date,
    s.name AS party,
        CASE
            WHEN (p.purchase_id IS NOT NULL) THEN 'دفع مع فاتورة شراء'::text
            ELSE 'سداد لمورد'::text
        END AS statement,
    0 AS amt_in,
    p.amount AS amt_out,
    p.notes,
    p.created_at,
    p.created_by
   FROM (supplier_payments p
     JOIN suppliers s ON ((s.id = p.supplier_id)))
  WHERE ((p.status = 'posted'::text) AND (p.account_id IS NOT NULL))
UNION ALL
 SELECT e.account_id,
    'expense'::text AS src,
    e.id,
    ('م-'::text || e.id) AS voucher,
    e.exp_date AS v_date,
    COALESCE(v.name, pp.name, '—'::text) AS party,
    ('مصروف: '::text || i.name) AS statement,
    0 AS amt_in,
    e.amount AS amt_out,
    e.notes,
    e.created_at,
    e.created_by
   FROM (((expenses e
     JOIN expense_items i ON ((i.id = e.item_id)))
     LEFT JOIN vehicles v ON ((v.id = e.vehicle_id)))
     LEFT JOIN people pp ON ((pp.id = e.person_id)))
  WHERE ((e.status = 'posted'::text) AND (e.account_id IS NOT NULL))
UNION ALL
 SELECT x.account_id,
    'voucher'::text AS src,
    x.id,
    (
        CASE
            WHEN (x.kind = 'in'::text) THEN 'إ.س-'::text
            ELSE 'إ.ص-'::text
        END || x.id) AS voucher,
    x.v_date,
    x.party,
    COALESCE(x.statement,
        CASE
            WHEN (x.kind = 'in'::text) THEN 'استلام نقدية'::text
            ELSE 'صرف نقدية'::text
        END) AS statement,
        CASE
            WHEN (x.kind = 'in'::text) THEN x.amount
            ELSE (0)::numeric
        END AS amt_in,
        CASE
            WHEN (x.kind = 'out'::text) THEN x.amount
            ELSE (0)::numeric
        END AS amt_out,
    x.notes,
    x.created_at,
    x.created_by
   FROM cash_vouchers x
  WHERE ((x.status = 'posted'::text) AND (x.account_id IS NOT NULL))
UNION ALL
 SELECT t.from_id AS account_id,
    'transfer'::text AS src,
    t.id,
    ('ت-'::text || t.id) AS voucher,
    t.t_date AS v_date,
    a.name AS party,
    ('تحويل إلى '::text || a.name) AS statement,
    0 AS amt_in,
    t.amount AS amt_out,
    t.notes,
    t.created_at,
    t.created_by
   FROM (account_transfers t
     JOIN accounts a ON ((a.id = t.to_id)))
  WHERE (t.status = 'posted'::text)
UNION ALL
 SELECT t.to_id AS account_id,
    'transfer'::text AS src,
    t.id,
    ('ت-'::text || t.id) AS voucher,
    t.t_date AS v_date,
    a.name AS party,
    ('تحويل من '::text || a.name) AS statement,
    t.amount AS amt_in,
    0 AS amt_out,
    t.notes,
    t.created_at,
    t.created_by
   FROM (account_transfers t
     JOIN accounts a ON ((a.id = t.from_id)))
  WHERE (t.status = 'posted'::text)
UNION ALL
 SELECT m.account_id, 'person'::text AS src, m.id, ('ش-'::text || m.id) AS voucher, m.m_date AS v_date, pe.name AS party,
    (case m.kind when 'advance' then 'سلفة' when 'repay' then 'رد سلفة' when 'withdrawal' then 'مسحوبات' else 'صرف' end) || coalesce(' - ' || m.statement, '') AS statement,
    case when public.pm_cash(m.kind) > 0 then m.amount else 0 end AS amt_in,
    case when public.pm_cash(m.kind) < 0 then m.amount else 0 end AS amt_out,
    m.notes, m.created_at, m.created_by
   FROM public.person_moves m JOIN public.people pe ON pe.id = m.person_id
  WHERE m.status = 'posted' AND m.account_id IS NOT NULL;
grant select on public.v_account_moves to authenticated;

-- السلف مش مصروف: البند يتقفل، واللي اتسجل عليه قبل كده باسم شخص يتنقل لحسابه (نفس الحساب، فالخزنة مبتتغيرش)
update public.expense_items set active = false where name = 'سلف';
insert into public.person_moves(person_id, m_date, kind, amount, account_id, statement, notes, created_by, created_at)
select e.person_id, e.exp_date, 'advance', e.amount, e.account_id, 'منقولة من المصروفات', e.notes, e.created_by, e.created_at
  from public.expenses e join public.expense_items i on i.id = e.item_id
 where i.name = 'سلف' and e.status = 'posted' and e.person_id is not null;
update public.expenses e set status = 'cancelled', cancel_reason = 'اتنقلت لحساب الشخص كسلفة (السلف مش مصروف)'
  from public.expense_items i
 where i.id = e.item_id and i.name = 'سلف' and e.status = 'posted' and e.person_id is not null;

-- مرتجع للمورد: فاتورة شراء علامتها مرتجع (الكميات بتخرج من المخزن والمبلغ بيقل من حساب المورد)
alter table public.purchases add column if not exists is_return boolean not null default false;
alter table public.stock_moves drop constraint if exists stock_moves_ref_type_check;
alter table public.stock_moves add constraint stock_moves_ref_type_check check (ref_type in ('opening','purchase','sale','return','adjust','cancel','purchase_return'));

create or replace function public.post_purchase_return(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare pid bigint; ln jsonb; d date := coalesce(nullif(p->>'purchase_date','')::date, cairo_today());
begin
  perform public.require_role('accountant','manager');
  if jsonb_array_length(coalesce(p->'lines','[]')) = 0 then raise exception 'المرتجع فاضي'; end if;
  if coalesce(trim(p->>'notes'),'') = '' then raise exception 'اكتب سبب المرتجع'; end if;
  insert into purchases(supplier_id, warehouse_id, supplier_invoice_no, purchase_date, notes, discount, is_return, received_name, received_at)
  values ((p->>'supplier_id')::int, 1, nullif(p->>'supplier_invoice_no',''), d, trim(p->>'notes'), 0, true, 'مرتجع للمورد', now())
  returning id into pid;
  for ln in select * from jsonb_array_elements(p->'lines') loop
    if coalesce((ln->>'qty')::numeric, 0) <= 0 or coalesce((ln->>'cost')::numeric, -1) < 0 then raise exception 'الكمية والسعر لازم يكونوا صح'; end if;
    insert into purchase_lines(purchase_id, product_id, qty, cost) values (pid, (ln->>'product_id')::int, (ln->>'qty')::numeric, (ln->>'cost')::numeric);
    insert into stock_moves(product_id, warehouse_id, qty, ref_type, ref_id, move_date, note)
    values ((ln->>'product_id')::int, 1, -(ln->>'qty')::numeric, 'purchase_return', pid, d, 'مرتجع للمورد');
  end loop;
  return pid;
end $$;
grant execute on function public.post_purchase_return(jsonb) to authenticated;

create or replace view public.v_supplier_balance with (security_invoker = true) as
SELECT s.id AS supplier_id, s.name,
  s.opening_balance
  + COALESCE((SELECT sum(CASE WHEN pu.is_return THEN -1 ELSE 1 END * l.qty * l.cost) FROM purchases pu JOIN purchase_lines l ON l.purchase_id = pu.id
               WHERE pu.supplier_id = s.id AND pu.status = 'posted'), 0)
  - COALESCE((SELECT sum(pu.discount) FROM purchases pu WHERE pu.supplier_id = s.id AND pu.status = 'posted'), 0)
  - COALESCE((SELECT sum(p.amount) FROM supplier_payments p WHERE p.supplier_id = s.id AND p.status = 'posted'), 0) AS balance
FROM suppliers s
WHERE has_role(VARIADIC ARRAY['manager'::text, 'accountant'::text, 'gm'::text]);
grant select on public.v_supplier_balance to authenticated;
