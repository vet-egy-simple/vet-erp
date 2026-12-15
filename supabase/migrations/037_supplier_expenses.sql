-- 037: موردين المصروفات (حسن الزيت، البنزينة...): الفاتورة تتسجل مصروف على العربية، وفي نفس الوقت دين على الشركة في حساب المورد
--   (مش من خزنة). لما ندفعله: «سداد لمورد» عادي من الحساب اللي نختاره. المصروف بيدخل في مصروفات اليوم مرة واحدة بس.
alter table public.suppliers add column if not exists is_expense boolean not null default false;   -- مورد مصروفات (زيت/جاز/بنزين)
alter table public.expenses  add column if not exists supplier_id int references public.suppliers(id);
alter table public.expenses  add column if not exists supplier_invoice_no text;
create index if not exists expenses_supplier on public.expenses(supplier_id) where supplier_id is not null;

-- مصروف على مورد (آجل) = ملوش حساب فلوس
create or replace function public.money_account() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text;
begin
  if tg_table_name = 'cash_vouchers' then
    if new.account_id is null then new.account_id := account_for_method('cash'); end if;
    return new;
  end if;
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

-- رصيد المورد = افتتاحي + مشتريات − مرتجع − خصم + مصروفات عليه − المدفوع
create or replace view public.v_supplier_balance with (security_invoker = true) as
select s.id as supplier_id, s.name,
  s.opening_balance
  + coalesce((select sum(case when pu.is_return then -1 else 1 end * l.qty * l.cost) from purchases pu join purchase_lines l on l.purchase_id = pu.id where pu.supplier_id = s.id and pu.status = 'posted'), 0)
  - coalesce((select sum(pu.discount) from purchases pu where pu.supplier_id = s.id and pu.status = 'posted'), 0)
  + coalesce((select sum(e.amount) from expenses e where e.supplier_id = s.id and e.status = 'posted'), 0)
  - coalesce((select sum(p.amount) from supplier_payments p where p.supplier_id = s.id and p.status = 'posted'), 0) as balance
from suppliers s
where public.has_role('manager','accountant','gm');
