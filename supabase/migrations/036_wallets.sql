-- 036: المحافظ الإلكترونية (طلب المستخدم 15/12). حسابات فلوس بس، ملهاش علاقة بحسابات الأشخاص (سلف وغيره).
-- الرصيد الافتتاحي صفر لحد ما المدير يكتبه من «الخزن والمحافظ» ← تعديل.
insert into public.accounts(name, kind) values
  ('ح/ عمر أحمد', 'wallet'), ('ح/ أم محمد', 'wallet'), ('ح/ عبدالفتاح مجدي', 'wallet'), ('ح/ إسلام أحمد', 'wallet'), ('ح/ المصري', 'wallet')
on conflict (name) do nothing;
-- حسابات قديمة فاضية (من غير ولا حركة) تتوقف علشان متزحمش القوايم. ترجع من «الموقوف كمان» ← تعديل ← شغال.
update public.accounts a set active = false
 where a.name in ('تحويلات بنكية (حركات قديمة)', 'شيكات وأخرى (حركات قديمة)') and a.opening_balance = 0
   and not exists (select 1 from public.v_account_moves m where m.account_id = a.id);
