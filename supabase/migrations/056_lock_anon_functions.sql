-- 056: قفل دوال البرنامج على الزوار اللي من غير دخول (anon).
-- كل الدوال كانت بترفض الزائر من جوه أصلًا؛ ده قفل إضافي من بره.
-- المفتوح للزوار بس: صفحة الفاتورة/كشف الحساب/الأرصدة باللينك، قائمة الأسعار، وفحص أول إعداد.
do $$
declare f record; auth_ok boolean; svc_ok boolean;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
  loop
    if f.proname in ('get_invoice_by_token', 'get_statement_by_token', 'public_customer_balances',
                     'public_price_list', 'needs_setup') then
      continue;
    end if;
    -- نحافظ على صلاحية اليوزرات المسجلين زي ما هي (الدوال الداخلية المقفولة في 028 تفضل مقفولة)
    auth_ok := has_function_privilege('authenticated', f.sig, 'EXECUTE');
    svc_ok := has_function_privilege('service_role', f.sig, 'EXECUTE');
    execute format('revoke execute on function %s from public, anon', f.sig);
    if auth_ok then execute format('grant execute on function %s to authenticated', f.sig); end if;
    if svc_ok then execute format('grant execute on function %s to service_role', f.sig); end if;
  end loop;
end $$;

-- أي دالة جديدة بعد كده متتفتحش للزوار تلقائي (لو محتاجة تتفتح، grant to anon صريح).
alter default privileges in schema public revoke execute on functions from public, anon;
