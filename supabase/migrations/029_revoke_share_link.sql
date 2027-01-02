-- 029: إلغاء لينك فاتورة اتبعت غلط: الرمز القديم يبطل فورًا، وعلامة «اتبعتت» تتشال عشان تتبعت تاني بلينك جديد
create or replace function public.revoke_share_links(p_ids bigint[], p_reason text) returns int
language plpgsql security definer set search_path = public as $$
declare n int; nm text;
begin
  perform public.require_role('accountant','manager');
  if coalesce(trim(p_reason), '') = '' then raise exception 'اكتب سبب إلغاء اللينك'; end if;
  select full_name into nm from profiles where id = auth.uid();
  insert into audit_log(user_id, user_name, table_name, row_id, action, old_data, new_data)
    select auth.uid(), nm, 'invoices', i.id::text, 'REVOKE_LINK', jsonb_build_object('wa_sent_at', i.wa_sent_at), jsonb_build_object('reason', p_reason)
    from invoices i where i.id = any(p_ids) and i.share_token is not null;
  update invoices set share_token = null, wa_sent_at = null, wa_sent_by = null where id = any(p_ids) and share_token is not null;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.revoke_share_links(bigint[], text) from public, anon;
grant execute on function public.revoke_share_links(bigint[], text) to authenticated;
