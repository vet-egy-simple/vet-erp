-- أول يوزر يتعمل من لوحة Supabase (Authentication > Add user) بيبقى المدير تلقائي.
-- بعد كده اليوزرات بتتعمل من شاشة «اليوزرات» في البرنامج بس.
create or replace function public.first_user_is_manager() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.profiles) then
    insert into public.profiles(id, username, full_name, role)
    values (new.id, split_part(new.email, '@', 1), 'المدير', 'manager');
  end if;
  return new;
end $$;
create trigger on_auth_user_first_manager after insert on auth.users
for each row execute function public.first_user_is_manager();
