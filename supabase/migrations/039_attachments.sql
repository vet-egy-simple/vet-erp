-- 039: صور الإيصالات والفواتير مع أي حركة فلوس (تحويل، سلفة، مصروف، عهدة، سداد، تحصيل، إشعار).
--   bucket خاص (مش عام): الصورة بتتفتح بلينك مؤقت للمدير والمحاسب والمدير العام بس. jpg/png/webp، أقصى 1.5 ميجا (البرنامج بيضغطها قبل الرفع لحوالي 150 ك.ب).
--   مفيش مسح: الصورة الغلط بتتعلم «مخفية» بسبب.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 1572864, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 1572864, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists receipts_insert on storage.objects;
drop policy if exists receipts_read on storage.objects;
create policy receipts_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and public.has_role('manager','accountant'));
create policy receipts_read on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and public.has_role('manager','accountant','gm'));

create table if not exists public.attachments (
  id bigserial primary key,
  ref_table text not null check (ref_table in ('transfer','person','expense','voucher','supplier','customer','custody','cash')),
  ref_id bigint not null,
  path text not null unique,
  bytes int,
  hidden boolean not null default false,
  hide_reason text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists attachments_ref on public.attachments(ref_table, ref_id);
drop trigger if exists attachments_audit on public.attachments;
drop trigger if exists attachments_nodelete on public.attachments;
create trigger attachments_audit after insert or update on public.attachments for each row execute function public.audit_trigger();
create trigger attachments_nodelete before delete on public.attachments for each row execute function public.no_delete();
alter table public.attachments enable row level security;
grant select, insert, update on public.attachments to authenticated;
grant usage on all sequences in schema public to authenticated;
drop policy if exists r_att on public.attachments;
drop policy if exists i_att on public.attachments;
drop policy if exists u_att on public.attachments;
create policy r_att on public.attachments for select to authenticated using (public.has_role('manager','accountant','gm'));
create policy i_att on public.attachments for insert to authenticated with check (public.has_role('manager','accountant') and not hidden);
create policy u_att on public.attachments for update to authenticated using (public.has_role('manager','accountant'));
