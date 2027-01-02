-- 059: البيع لموظف/سواق من اعتماد الفواتير (21/12)
--   نفس فكرة ربط المورد بعميل (007 customers.supplier_id): الشخص من «حسابات الأشخاص» بيتربط بحساب عميل
--   بيتعمل تلقائي أول مرة يتباع له، والفاتورة بتتسجل على حساب العميل ده (تحصيل وكشف حساب عادي).
alter table public.customers add column if not exists person_id int unique references public.people(id);
