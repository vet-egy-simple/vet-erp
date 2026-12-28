-- 072: إلغاء العهد. أي فلوس كانت بتنزل على «عهدة السواق» بقت تنزل على الخزنة الرئيسية.
-- نفس دالة 042، والتغيير: مفيش اختيار تلقائي لعهدة المحصّل، ولو جهاز لسه على نسخة قديمة بعت حساب عهدة بيتحول للخزنة.
-- اسم اللي حصّل (collector_id) بيفضل متسجل زي ما هو. الملف ده مش بيلمس أي رصيد قديم.
create or replace function public.money_account() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text;
begin
  if new.account_id is not null and exists (select 1 from accounts where id = new.account_id and kind = 'custody') then
    new.account_id := account_for_method('cash');
  end if;
  if tg_table_name = 'cash_vouchers' then
    if new.account_id is null then new.account_id := account_for_method('cash'); end if;
    return new;
  end if;
  if new.party_xfer_id is not null and new.account_id is null then new.method := 'other'; return new; end if;
  if tg_table_name = 'expenses' then
    if new.supplier_id is not null then new.account_id := null; new.method := 'other'; return new; end if;
  end if;
  if tg_table_name = 'customer_payments' then
    if new.kind <> 'payment' then new.account_id := null; return new; end if;
  end if;
  if new.account_id is null then new.account_id := account_for_method(new.method); end if;
  select kind into k from accounts where id = new.account_id;
  if k = 'wallet' then new.method := 'wallet';
  elsif k = 'bank' then if new.method not in ('transfer','cheque','other') then new.method := 'transfer'; end if;
  else new.method := 'cash';
  end if;
  return new;
end $$;

-- السواق الجديد مبقاش يتعمله حساب عهدة
create or replace function public.driver_custody() returns trigger
language plpgsql security definer set search_path = public as $$ begin return new; end $$;

-- مفيش صرف/توريد عهدة جديد (الشاشة اتشالت، وده للأجهزة اللي لسه على نسخة قديمة)
create or replace function public.no_custody_transfer() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from accounts where id in (new.from_id, new.to_id) and kind = 'custody') then
    raise exception 'العهد اتلغت. الفلوس بتتسجل على الخزنة على طول. اعمل Ctrl+F5';
  end if;
  return new;
end $$;
create or replace trigger account_transfers_no_custody before insert on public.account_transfers
  for each row execute function public.no_custody_transfer();
