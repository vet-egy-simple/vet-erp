-- 073: أرصدة العهد القديمة تدخل الخزنة الرئيسية كأن العهد مكانتش موجودة. يتشغل بعد 072 وبموافقة صريحة، لأنه بيغيّر رصيد الخزنة.
-- الأثر: الخزنة الرئيسية += مجموع أرصدة العهد (بالسالب يعني الخزنة بتقل). إجمالي الفلوس في السيستم مبيتغيرش، ولا أرصدة العملاء ولا المصروفات.
-- مفيش مسح: الحركة بتتنقل لحساب الخزنة، و«رجوع/صرف العهدة» اللي بين العهدة والخزنة بيتلغي بسبب. الأصل محفوظ في backup_custody_073.
do $$
declare t int := account_for_method('cash'); tot0 numeric; tr0 numeric; cu0 numeric; tot1 numeric; tr1 numeric;
begin
  if t is null then raise exception 'الخزنة الرئيسية مش موجودة'; end if;
  create temp table _bal on commit drop as
    select a.id, a.kind, a.opening_balance + coalesce((select sum(m.amt_in - m.amt_out) from v_account_moves m where m.account_id = a.id), 0) as b from accounts a;
  select sum(b), sum(b) filter (where id = t), coalesce(sum(b) filter (where kind = 'custody'), 0) into tot0, tr0, cu0 from _bal;

  create table backup_custody_073 (tbl text, id bigint, old_row jsonb, saved_at timestamptz default now());
  alter table backup_custody_073 enable row level security;   -- من غير سياسات: محدش يقراه من البرنامج
  insert into backup_custody_073(tbl, id, old_row)
    select 'accounts', a.id, to_jsonb(a) from accounts a where kind = 'custody' or id = t
    union all select 'customer_payments', x.id, to_jsonb(x) from customer_payments x join accounts a on a.id = x.account_id and a.kind = 'custody'
    union all select 'supplier_payments', x.id, to_jsonb(x) from supplier_payments x join accounts a on a.id = x.account_id and a.kind = 'custody'
    union all select 'expenses', x.id, to_jsonb(x) from expenses x join accounts a on a.id = x.account_id and a.kind = 'custody'
    union all select 'cash_vouchers', x.id, to_jsonb(x) from cash_vouchers x join accounts a on a.id = x.account_id and a.kind = 'custody'
    union all select 'person_moves', x.id, to_jsonb(x) from person_moves x join accounts a on a.id = x.account_id and a.kind = 'custody'
    union all select 'account_transfers', x.id, to_jsonb(x) from account_transfers x
      where exists (select 1 from accounts a where a.id in (x.from_id, x.to_id) and a.kind = 'custody');

  update customer_payments set account_id = t where account_id in (select id from accounts where kind = 'custody');
  update supplier_payments set account_id = t where account_id in (select id from accounts where kind = 'custody');
  update expenses          set account_id = t where account_id in (select id from accounts where kind = 'custody');
  update cash_vouchers     set account_id = t where account_id in (select id from accounts where kind = 'custody');
  update person_moves      set account_id = t where account_id in (select id from accounts where kind = 'custody');

  -- عهدة ↔ الخزنة (أو عهدة ↔ عهدة): الطرفين بقوا نفس الحساب، فالتحويل بيتلغي
  update account_transfers x set status = 'cancelled', cancel_reason = 'إلغاء العهد (073)'
   where status = 'posted' and exists (select 1 from accounts a where a.id in (x.from_id, x.to_id) and a.kind = 'custody')
     and not exists (select 1 from accounts a where a.id in (x.from_id, x.to_id) and a.kind <> 'custody' and a.id <> t);
  -- عهدة ↔ محفظة/بنك: بقت الخزنة ↔ المحفظة
  update account_transfers set from_id = t where status = 'posted' and from_id in (select id from accounts where kind = 'custody');
  update account_transfers set to_id   = t where status = 'posted' and to_id   in (select id from accounts where kind = 'custody');

  update accounts set opening_balance = opening_balance + (select coalesce(sum(opening_balance), 0) from accounts where kind = 'custody') where id = t;
  update accounts set opening_balance = 0, active = false where kind = 'custody';

  -- مراجعة: لو أي رقم مش مظبوط كله بيرجع زي ما كان
  truncate _bal;
  insert into _bal select a.id, a.kind, a.opening_balance + coalesce((select sum(m.amt_in - m.amt_out) from v_account_moves m where m.account_id = a.id), 0) from accounts a;
  select sum(b), sum(b) filter (where id = t) into tot1, tr1 from _bal;
  if exists (select 1 from _bal where kind = 'custody' and abs(b) > 0.001) then raise exception 'لسه فيه رصيد على عهدة'; end if;
  if abs(tot0 - tot1) > 0.001 or abs(tr1 - (tr0 + cu0)) > 0.001 then raise exception 'الأرقام مش مطابقة: خزنة % ← %، عهد %', tr0, tr1, cu0; end if;
  raise notice 'الخزنة: % ← % (العهد كانت %)', tr0, tr1, cu0;
end $$;
