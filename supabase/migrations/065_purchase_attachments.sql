-- 065: صور مع فاتورة الشراء (لقطة شاشة ملصوقة في الملحوظات). نفس جدول وbucket الإيصالات (039)، بس بنسمح بنوع «purchase».
alter table public.attachments drop constraint if exists attachments_ref_table_check;
alter table public.attachments add constraint attachments_ref_table_check
  check (ref_table in ('transfer','person','expense','voucher','supplier','customer','custody','cash','purchase'));
