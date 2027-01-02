-- 016: علامة «اتبعت واتساب» على الفاتورة (عشان الرسالة متتكررش بين المحاسبين). آمن لو اتكرر. بعد 015.
alter table public.invoices add column if not exists wa_sent_at timestamptz;
alter table public.invoices add column if not exists wa_sent_by uuid;

create or replace function public.mark_wa_sent(p_ids bigint[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform public.require_role('accountant','manager');
  update invoices set wa_sent_at = now(), wa_sent_by = auth.uid() where id = any(p_ids) and status = 'approved';
  get diagnostics n = row_count; return n;
end $$;
revoke all on function public.mark_wa_sent(bigint[]) from public, anon;
grant execute on function public.mark_wa_sent(bigint[]) to authenticated;
