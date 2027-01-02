-- 017: مكان PDF الفواتير اللي بتتبعت واتساب (Supabase Storage).
--   الملف بيتقري بلينك عام فيه رقم عشوائي طويل (مستحيل يتخمن)، ومحدش يقدر يعرض قايمة الملفات.
--   الرفع للمحاسب والمدير بس. PDF بس، وأقصى حجم 2 ميجا. آمن لو اتكرر. بعد 016.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('invoice-pdf', 'invoice-pdf', true, 2097152, array['application/pdf'])
on conflict (id) do update set public = true, file_size_limit = 2097152, allowed_mime_types = array['application/pdf'];

drop policy if exists inv_pdf_insert on storage.objects;
create policy inv_pdf_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'invoice-pdf' and public.has_role('manager','accountant'));
