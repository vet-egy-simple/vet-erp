-- 041: «الدنيا كوكتيل» (طلب المستخدم 15/12): الفلوس ممكن تروح/تيجي من أي حساب في السيستم، مش خزنة/محفظة بس.
--   مثال: عميل يدفع لمورد عننا، مورد يدفع لمورد، عميل لعميل، شخص يدفع مصروف.
--   كل عملية = رأس (party_transfers) + قيدين: طرف دائن (اللي دفع/اداله) وطرف مدين (اللي استلم).
--   القيود بتتسجل في نفس الجداول اللي الأرصدة بتتحسب منها، فكل الأرصدة والكشوف بتتحسب لوحدها:
--     عميل دائن = تحصيل (+)، عميل مدين = تحصيل بالسالب (−)
--     مورد مدين = سداد (+)، مورد دائن = سداد بالسالب (−)
--     شخص مدين = «سلفة» من غير حساب فلوس، شخص دائن = «مستحق له»
--     مصروف مدين = مصروف من غير حساب فلوس (بيدخل في مصروفات اليوم عادي)
--   الحركات دي مالهاش حساب فلوس (account_id فاضي)، فمبتأثرش على الخزن والمحافظ. الإلغاء بسبب بيلغي القيدين مع بعض.
create table if not exists public.party_transfers (
  id bigserial primary key,
  t_date date not null default public.cairo_today(),
  amount numeric(14,2) not null check (amount > 0),
  cr_type text not null check (cr_type in ('customer','supplier','person')),
  cr_id int not null,
  dr_type text not null check (dr_type in ('customer','supplier','person','expense')),
  dr_id bigint,
  cr_name text, dr_name text,
  notes text,
  status text not null default 'posted' check (status in ('posted','cancelled')),
  cancel_reason text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
do $$
begin
  drop trigger if exists party_transfers_audit on public.party_transfers;
  drop trigger if exists party_transfers_nodelete on public.party_transfers;
  create trigger party_transfers_audit after insert or update on public.party_transfers for each row execute function public.audit_trigger();
  create trigger party_transfers_nodelete before delete on public.party_transfers for each row execute function public.no_delete();
end $$;
alter table public.party_transfers enable row level security;
grant select on public.party_transfers to authenticated;
drop policy if exists r_ptr on public.party_transfers;
create policy r_ptr on public.party_transfers for select to authenticated using (public.has_role('manager','accountant','gm'));

alter table public.customer_payments add column if not exists party_xfer_id bigint references public.party_transfers(id);
alter table public.supplier_payments add column if not exists party_xfer_id bigint references public.party_transfers(id);
alter table public.person_moves      add column if not exists party_xfer_id bigint references public.party_transfers(id);
alter table public.expenses          add column if not exists party_xfer_id bigint references public.party_transfers(id);
-- السالب مسموح بس في قيود التحويل بين الأطراف
alter table public.customer_payments drop constraint if exists customer_payments_amount_check;
alter table public.customer_payments add constraint customer_payments_amount_check check (amount > 0 or (party_xfer_id is not null and amount <> 0));
alter table public.supplier_payments drop constraint if exists supplier_payments_amount_check;
alter table public.supplier_payments add constraint supplier_payments_amount_check check (amount > 0 or (party_xfer_id is not null and amount <> 0));

-- قيود التحويل مالهاش حساب فلوس
create or replace function public.money_account() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text;
begin
  if tg_table_name = 'cash_vouchers' then
    if new.account_id is null then new.account_id := account_for_method('cash'); end if;
    return new;
  end if;
  if new.party_xfer_id is not null then new.account_id := null; new.method := 'other'; return new; end if;
  if tg_table_name = 'expenses' and new.supplier_id is not null then
    new.account_id := null; new.method := 'other'; return new;
  end if;
  if tg_table_name = 'customer_payments' then
    if new.kind <> 'payment' then new.account_id := null; return new; end if;
    if new.account_id is null and new.collector_id is not null then
      select id into new.account_id from accounts where kind = 'custody' and holder_id = new.collector_id and active;
    end if;
  end if;
  if new.account_id is null then new.account_id := account_for_method(new.method); end if;
  select kind into k from accounts where id = new.account_id;
  if k = 'wallet' then new.method := 'wallet';
  elsif k = 'bank' then if new.method not in ('transfer','cheque','other') then new.method := 'transfer'; end if;
  else new.method := 'cash';
  end if;
  return new;
end $$;

create or replace function public.party_name(t text, i bigint) returns text language sql stable security definer set search_path = public as $$
  select case t when 'customer' then (select name from customers where id = i) when 'supplier' then (select name from suppliers where id = i)
    when 'person' then (select name from people where id = i) when 'expense' then 'مصروف' end $$;

-- p: {cr:{t,id}, dr:{t,id}, amount, date, notes, expense:{item_id, vehicle_id, person_id}}
--   cr = اللي دفع (أو اللي الفلوس اتحسبت عليه)، dr = اللي استلم (أو المصروف)
create or replace function public.post_party_transfer(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a numeric := (p->>'amount')::numeric; d date := coalesce(nullif(p->>'date','')::date, cairo_today());
  ct text := p->'cr'->>'t'; ci int := (p->'cr'->>'id')::int; dt text := p->'dr'->>'t'; di bigint := nullif(p->'dr'->>'id','')::bigint;
  cn text; dn text; nt text; xid bigint; rid bigint; rid2 bigint; ok boolean;
begin
  perform require_role('manager','accountant');
  if is_month_closed(d) then raise exception 'الشهر ده مقفول'; end if;
  if coalesce(a, 0) <= 0 then raise exception 'اكتب المبلغ'; end if;
  if ct not in ('customer','supplier','person') or dt not in ('customer','supplier','person','expense') then raise exception 'نوع حساب غلط'; end if;
  if ct = dt and ci = di then raise exception 'اختار حسابين مختلفين'; end if;
  cn := party_name(ct, ci); if cn is null then raise exception 'الحساب اللي دفع مش موجود'; end if;
  if dt <> 'expense' then dn := party_name(dt, di); if dn is null then raise exception 'الحساب اللي استلم مش موجود'; end if; end if;
  if (ct = 'person' and (select kind from people where id = ci) = 'partner' or dt = 'person' and (select kind from people where id = di) = 'partner') and not has_role('manager') then
    raise exception 'حسابات الشركاء للمدير بس'; end if;
  if dt = 'expense' then
    dn := 'مصروف: ' || coalesce((select name from expense_items where id = (p->'expense'->>'item_id')::int), '');
    if (select needs_vehicle from expense_items where id = (p->'expense'->>'item_id')::int) and nullif(p->'expense'->>'vehicle_id','') is null then raise exception 'المصروف ده لازم يتسجل على عربية'; end if;
  end if;
  nt := 'تحويل من ' || cn || ' إلى ' || dn || coalesce(' · ' || nullif(trim(p->>'notes'),''), '');
  insert into party_transfers(t_date, amount, cr_type, cr_id, dr_type, dr_id, cr_name, dr_name, notes)
  values (d, a, ct, ci, dt, di, cn, dn, nullif(trim(p->>'notes'),'')) returning id into xid;
  -- الطرف الدائن
  if ct = 'customer' then insert into customer_payments(customer_id, pay_date, amount, kind, notes, party_xfer_id) values (ci, d, a, 'payment', nt, xid) returning id into rid;
  elsif ct = 'supplier' then insert into supplier_payments(supplier_id, pay_date, amount, notes, party_xfer_id) values (ci, d, -a, nt, xid) returning id into rid;
  else insert into person_moves(person_id, m_date, kind, amount, statement, notes, party_xfer_id) values (ci, d, 'due', a, 'تحويل إلى ' || dn, nullif(trim(p->>'notes'),''), xid) returning id into rid;
  end if;
  -- الطرف المدين
  if dt = 'customer' then insert into customer_payments(customer_id, pay_date, amount, kind, notes, party_xfer_id) values (di, d, -a, 'payment', nt, xid) returning id into rid2;
  elsif dt = 'supplier' then insert into supplier_payments(supplier_id, pay_date, amount, notes, party_xfer_id) values (di, d, a, nt, xid) returning id into rid2;
  elsif dt = 'person' then insert into person_moves(person_id, m_date, kind, amount, statement, notes, party_xfer_id) values (di, d, 'advance', a, 'تحويل من ' || cn, nullif(trim(p->>'notes'),''), xid) returning id into rid2;
  else insert into expenses(exp_date, item_id, amount, vehicle_id, person_id, notes, party_xfer_id)
       values (d, (p->'expense'->>'item_id')::int, a, nullif(p->'expense'->>'vehicle_id','')::int, nullif(p->'expense'->>'person_id','')::int, nt, xid) returning id into rid2;
       update party_transfers set dr_id = rid2 where id = xid;
  end if;
  return jsonb_build_object('xfer_id', xid, 'cr_row', rid, 'dr_row', rid2);
end $$;

create or replace function public.cancel_party_transfer(p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_role('manager','accountant');
  if coalesce(trim(p_reason),'') = '' then raise exception 'لازم تكتب السبب'; end if;
  update party_transfers set status = 'cancelled', cancel_reason = trim(p_reason) where id = p_id and status = 'posted';
  if not found then raise exception 'العملية مش موجودة أو ملغية'; end if;
  update customer_payments set status = 'cancelled', cancel_reason = trim(p_reason) where party_xfer_id = p_id and status = 'posted';
  update supplier_payments set status = 'cancelled', cancel_reason = trim(p_reason) where party_xfer_id = p_id and status = 'posted';
  update person_moves      set status = 'cancelled', cancel_reason = trim(p_reason) where party_xfer_id = p_id and status = 'posted';
  update expenses          set status = 'cancelled', cancel_reason = trim(p_reason) where party_xfer_id = p_id and status = 'posted';
end $$;
revoke all on function public.post_party_transfer(jsonb), public.cancel_party_transfer(bigint, text) from public, anon;
grant execute on function public.post_party_transfer(jsonb), public.cancel_party_transfer(bigint, text) to authenticated;

-- 041b: إلغاء أي قيد من تحويل بين طرفين (من الكشف أو التحصيلات أو المصروفات) بيلغي الطرف التاني معاه
do $$
declare d text;
begin
  d := pg_get_functiondef('public.cancel_payment(text,bigint,text)'::regprocedure);
  d := replace(d, $q$if coalesce(trim(p_reason),'') = '' then raise exception 'لازم تكتب السبب'; end if;$q$,
    $q$if coalesce(trim(p_reason),'') = '' then raise exception 'لازم تكتب السبب'; end if;
  declare x bigint; begin
    x := case p_table when 'customer' then (select party_xfer_id from customer_payments where id = p_id) when 'supplier' then (select party_xfer_id from supplier_payments where id = p_id)
      when 'expense' then (select party_xfer_id from expenses where id = p_id) end;
    if x is not null then perform cancel_party_transfer(x, p_reason); return; end if;
  end;$q$);
  execute d;
  d := pg_get_functiondef('public.cancel_person_move(bigint,text)'::regprocedure);
  d := replace(d, $q$if coalesce(trim(p_reason),'') = '' then raise exception 'لازم تكتب السبب'; end if;$q$,
    $q$if coalesce(trim(p_reason),'') = '' then raise exception 'لازم تكتب السبب'; end if;
  if (select party_xfer_id from person_moves where id = p_id) is not null then perform cancel_party_transfer((select party_xfer_id from person_moves where id = p_id), p_reason); return; end if;$q$);
  execute d;
end $$;
