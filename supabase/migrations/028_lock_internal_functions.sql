-- 028: قفل دالتين داخليتين على الزوار من غير تسجيل دخول (anon). البرنامج بيستخدمهم من جوه دوال تانية بس.
revoke execute on function public.custody_account(integer) from public, anon;
grant execute on function public.custody_account(integer) to authenticated;
revoke execute on function public.money_account() from public, anon;
