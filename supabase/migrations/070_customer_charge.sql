-- 070: «مبلغ على العميل»: بيع حاجة مش في الأصناف (ورق، شكاير...) ببيان ومبلغ بس، من غير مخزون ولا خزنة.
-- بيتسجل في customer_payments بـ kind = 'charge' ومبلغ بالسالب، فكل أماكن حساب الرصيد (الأرصدة، الكشف، السابق في الفاتورة، اللينكات) بتزود المديونية لوحدها.
alter table public.customer_payments drop constraint if exists customer_payments_kind_check;
alter table public.customer_payments add constraint customer_payments_kind_check check (kind in ('payment','discount','charge'));
alter table public.customer_payments drop constraint if exists customer_payments_amount_check;
alter table public.customer_payments add constraint customer_payments_amount_check check (
  case when kind = 'charge' then amount < 0 and account_id is null and invoice_id is null and party_xfer_id is null and coalesce(trim(notes), '') <> ''
       else amount > 0 or (party_xfer_id is not null and amount <> 0) end);

-- كشف الحساب من لينك العميل: البيان بيرجع مع المبلغ ده بس (ملاحظات التحصيل الداخلية مبتظهرش للعميل)
do $$
declare s text := replace(pg_get_functiondef('public.get_statement_by_token(text,date,date)'::regprocedure), E'\r', '');
  o text := '''kind'', p.kind,'; n text := '''kind'', p.kind, ''note'', case when p.kind = ''charge'' then p.notes end,';
begin
  if position(n in s) > 0 then return; end if;
  if position(o in s) = 0 then raise exception 'get_statement_by_token اتغيرت: راجع 070'; end if;
  execute replace(s, o, n);
end $$;
