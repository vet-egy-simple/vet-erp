-- 042: التحويل بين حسابين بقى بين أي حسابين: خزنة/محفظة/عهدة ↔ عميل/مورد/شخص، أو طرف ↔ طرف.
alter table public.party_transfers drop constraint if exists party_transfers_cr_type_check;
alter table public.party_transfers drop constraint if exists party_transfers_dr_type_check;
alter table public.party_transfers add constraint party_transfers_cr_type_check check (cr_type in ('customer','supplier','person','account'));
alter table public.party_transfers add constraint party_transfers_dr_type_check check (dr_type in ('customer','supplier','person','expense','account'));
-- قيد التحويل اللي معاه حساب فلوس بيفضل على الحساب ده
create or replace function public.money_account() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text;
begin
  if tg_table_name = 'cash_vouchers' then
    if new.account_id is null then new.account_id := account_for_method('cash'); end if;
    return new;
  end if;
  if new.party_xfer_id is not null and new.account_id is null then new.method := 'other'; return new; end if;
  if tg_table_name = 'expenses' then
    if new.supplier_id is not null then new.account_id := null; new.method := 'other'; return new; end if;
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
create or replace function public.post_party_transfer(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a numeric := (p->>'amount')::numeric; d date := coalesce(nullif(p->>'date','')::date, cairo_today());
  ct text := p->'cr'->>'t'; ci int := (p->'cr'->>'id')::int; dt text := p->'dr'->>'t'; di bigint := nullif(p->'dr'->>'id','')::bigint;
  cn text; dn text; nt text; xid bigint; rid bigint; rid2 bigint; acc int; ok boolean;
begin
  perform require_role('manager','accountant');
  if is_month_closed(d) then raise exception 'الشهر ده مقفول'; end if;
  if coalesce(a, 0) <= 0 then raise exception 'اكتب المبلغ'; end if;
  if ct not in ('customer','supplier','person','account') or dt not in ('customer','supplier','person','expense','account') or (ct = 'account' and dt in ('account','expense')) then raise exception 'نوع حساب غلط'; end if;
  if ct = 'account' then acc := ci; elsif dt = 'account' then acc := di; end if;
  if acc is not null and not exists(select 1 from accounts where id = acc and active) then raise exception 'الحساب مش موجود'; end if;
  if ct = dt and ci = di then raise exception 'اختار حسابين مختلفين'; end if;
  cn := case when ct = 'account' then (select name from accounts where id = ci) else party_name(ct, ci) end; if cn is null then raise exception 'الحساب اللي دفع مش موجود'; end if;
  if dt <> 'expense' then dn := case when dt = 'account' then (select name from accounts where id = di) else party_name(dt, di) end; if dn is null then raise exception 'الحساب اللي استلم مش موجود'; end if; end if;
  if (ct = 'person' and (select kind from people where id = ci) = 'partner' or dt = 'person' and (select kind from people where id = di) = 'partner') and not has_role('manager') then
    raise exception 'حسابات الشركاء للمدير بس'; end if;
  if dt = 'expense' then
    dn := 'مصروف: ' || coalesce((select name from expense_items where id = (p->'expense'->>'item_id')::int), '');
    if (select needs_vehicle from expense_items where id = (p->'expense'->>'item_id')::int) and nullif(p->'expense'->>'vehicle_id','') is null then raise exception 'المصروف ده لازم يتسجل على عربية'; end if;
  end if;
  nt := 'تحويل من ' || cn || ' إلى ' || dn || coalesce(' · ' || nullif(trim(p->>'notes'),''), '');
  insert into party_transfers(t_date, amount, cr_type, cr_id, dr_type, dr_id, cr_name, dr_name, notes)
  values (d, a, ct, ci, dt, di, cn, dn, nullif(trim(p->>'notes'),'')) returning id into xid;
  -- الطرف الدائن (لو الطرف التاني خزنة/محفظة: القيد ده نفسه بيدخل الفلوس فيها)
  if ct = 'customer' then insert into customer_payments(customer_id, pay_date, amount, kind, notes, party_xfer_id, account_id) values (ci, d, a, 'payment', nt, xid, case when dt = 'account' then acc end) returning id into rid;
  elsif ct = 'supplier' then insert into supplier_payments(supplier_id, pay_date, amount, notes, party_xfer_id, account_id) values (ci, d, -a, nt, xid, case when dt = 'account' then acc end) returning id into rid;
  elsif ct = 'person' then insert into person_moves(person_id, m_date, kind, amount, statement, notes, party_xfer_id, account_id) values (ci, d, case when dt = 'account' then 'repay' else 'due' end, a, 'تحويل إلى ' || dn, nullif(trim(p->>'notes'),''), xid, case when dt = 'account' then acc end) returning id into rid;
  end if;
  -- الطرف المدين (لو اللي دفع خزنة/محفظة: الفلوس بتخرج منها في القيد ده)
  if dt = 'customer' then insert into customer_payments(customer_id, pay_date, amount, kind, notes, party_xfer_id, account_id) values (di, d, -a, 'payment', nt, xid, case when ct = 'account' then acc end) returning id into rid2;
  elsif dt = 'supplier' then insert into supplier_payments(supplier_id, pay_date, amount, notes, party_xfer_id, account_id) values (di, d, a, nt, xid, case when ct = 'account' then acc end) returning id into rid2;
  elsif dt = 'person' then insert into person_moves(person_id, m_date, kind, amount, statement, notes, party_xfer_id, account_id) values (di, d, 'advance', a, 'تحويل من ' || cn, nullif(trim(p->>'notes'),''), xid, case when ct = 'account' then acc end) returning id into rid2;
  elsif dt = 'account' then null;
  else insert into expenses(exp_date, item_id, amount, vehicle_id, person_id, notes, party_xfer_id)
       values (d, (p->'expense'->>'item_id')::int, a, nullif(p->'expense'->>'vehicle_id','')::int, nullif(p->'expense'->>'person_id','')::int, nt, xid) returning id into rid2;
       update party_transfers set dr_id = rid2 where id = xid;
  end if;
  return jsonb_build_object('xfer_id', xid, 'cr_row', rid, 'dr_row', rid2);
end $$;


-- 042b: تصليح مهم: الشرط «expenses and new.supplier_id» كان بيوقع أي تحصيل عادي (customer_payments مفيهوش supplier_id) من بعد 037.
--   (اتطبق: money_account بقت if متداخلة — نفس النسخة اللي فوق بس الشرط ده بقى: if tg_table_name = 'expenses' then if new.supplier_id is not null ...)
-- 042c: post_party_transfer بتقبل cr_kind/dr_kind لحركة الشخص (مثلا رد سلفة بدل مستحق) بشرط الاتجاه يبقى صح (pm_side).
