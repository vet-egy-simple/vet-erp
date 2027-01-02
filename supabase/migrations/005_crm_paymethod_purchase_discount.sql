-- =====================================================================
-- 005: سجل مكالمات خدمة العملاء + طريقة الدفع + خصم فاتورة الشراء
-- =====================================================================

-- ---------- 1) سجل المكالمات والتواصل ----------
create table if not exists public.crm_calls (
  id bigserial primary key,
  customer_id int not null references public.customers(id),
  call_at timestamptz not null default now(),
  user_id uuid default auth.uid(),
  channel text not null default 'call' check (channel in ('call','whatsapp','visit','other')),
  outcome text not null default 'other' check (outcome in ('ordered','will_order','no_answer','complaint','not_interested','other')),
  summary text,
  next_follow_up date,
  created_at timestamptz not null default now()
);
create index if not exists crm_calls_customer on public.crm_calls(customer_id, call_at desc);

-- المسؤول عن متابعة العميل
alter table public.customers add column if not exists crm_owner uuid references public.profiles(id);

create trigger crm_calls_audit after insert or update on public.crm_calls for each row execute function public.audit_trigger();
create trigger crm_calls_nodelete before delete on public.crm_calls for each row execute function public.no_delete();
alter table public.crm_calls enable row level security;
revoke all on public.crm_calls from anon;
grant select, insert on public.crm_calls to authenticated;
grant usage on sequence public.crm_calls_id_seq to authenticated;
create policy r_crm on public.crm_calls for select to authenticated using (public.has_role('manager','crm','accountant'));
create policy w_crm on public.crm_calls for insert to authenticated
  with check (public.has_role('manager','crm') and user_id = auth.uid());

-- تحديد المسؤول عن متابعة العميل (خدمة العملاء أو المدير)
create or replace function public.set_crm_owner(p_customer int, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_role('crm','manager');
  update customers set crm_owner = p_user where id = p_customer;
end $$;
revoke all on function public.set_crm_owner(int, uuid) from anon, public;
grant execute on function public.set_crm_owner(int, uuid) to authenticated;

-- ---------- 2) طريقة الدفع ----------
alter table public.customer_payments add column if not exists method text not null default 'cash'
  check (method in ('cash','transfer','wallet','cheque','other'));
alter table public.supplier_payments add column if not exists method text not null default 'cash'
  check (method in ('cash','transfer','wallet','cheque','other'));

-- ---------- 3) خصم فاتورة الشراء ----------
alter table public.purchases add column if not exists discount numeric(14,2) not null default 0 check (discount >= 0);

create or replace view public.v_supplier_balance with (security_invoker = true) as
select s.id as supplier_id, s.name,
       s.opening_balance
       + coalesce((select sum(l.qty * l.cost) from public.purchases pu join public.purchase_lines l on l.purchase_id = pu.id
                   where pu.supplier_id = s.id and pu.status = 'posted'), 0)
       - coalesce((select sum(pu.discount) from public.purchases pu
                   where pu.supplier_id = s.id and pu.status = 'posted'), 0)
       - coalesce((select sum(amount) from public.supplier_payments p
                   where p.supplier_id = s.id and p.status = 'posted'), 0) as balance
from public.suppliers s
where public.has_role('manager','accountant');

-- post_purchase بقت بتاخد discount (الباقي زي ما هو)
create or replace function public.post_purchase(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare pid bigint; ln jsonb; pr record; ex date; wid int;
begin
  perform public.require_role('accountant','manager');
  if jsonb_array_length(coalesce(p->'lines','[]')) = 0 then raise exception 'الفاتورة فاضية'; end if;
  wid := coalesce((p->>'warehouse_id')::int, 1);
  insert into purchases(supplier_id, warehouse_id, supplier_invoice_no, purchase_date, notes, discount)
  values ((p->>'supplier_id')::int, wid, p->>'supplier_invoice_no',
          coalesce((p->>'purchase_date')::date, cairo_today()), p->>'notes', coalesce((p->>'discount')::numeric, 0))
  returning id into pid;
  for ln in select * from jsonb_array_elements(p->'lines') loop
    select * into pr from products where id = (ln->>'product_id')::int;
    if not found then raise exception 'صنف مش موجود'; end if;
    ex := case when coalesce(ln->>'expiry','') = '' then null
               else to_date(left(ln->>'expiry', 7) || '-01', 'YYYY-MM-DD') end;
    if pr.kind = 'دواء' and ex is null then
      raise exception 'لازم تكتب شهر وسنة الصلاحية للصنف: %', pr.name;
    end if;
    insert into purchase_lines(purchase_id, product_id, qty, cost, expiry, batch)
    values (pid, pr.id, (ln->>'qty')::numeric, (ln->>'cost')::numeric, ex, nullif(ln->>'batch',''));
    insert into stock_moves(product_id, warehouse_id, qty, ref_type, ref_id, expiry, batch, move_date)
    values (pr.id, wid, (ln->>'qty')::numeric, 'purchase', pid, ex, nullif(ln->>'batch',''),
            coalesce((p->>'purchase_date')::date, cairo_today()));
    if (ln->>'cost')::numeric <> pr.wholesale_price then
      update price_requests set new_price = (ln->>'cost')::numeric, purchase_id = pid, requested_at = now()
       where product_id = pr.id and status = 'pending';
      if not found then
        insert into price_requests(product_id, purchase_id, old_price, new_price)
        values (pr.id, pid, pr.wholesale_price, (ln->>'cost')::numeric);
      end if;
    end if;
  end loop;
  return pid;
end $$;

-- خدمة العملاء تشوف أسماء الموظفين (عشان المسؤول عن المتابعة)
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.has_role('manager','accountant','crm'));
