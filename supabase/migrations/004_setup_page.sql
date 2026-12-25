-- بدل «أول يوزر يبقى المدير»: المدير بيتعمل من صفحة الإعداد في البرنامج نفسه
-- (مرة واحدة بس، وطالما مفيش ولا يوزر). كده أي تسجيل من بره ملوش أي صلاحية.
drop trigger if exists on_auth_user_first_manager on auth.users;
drop function if exists public.first_user_is_manager();

create or replace function public.needs_setup() returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.profiles)
$$;
grant execute on function public.needs_setup() to anon, authenticated;
