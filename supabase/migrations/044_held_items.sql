-- 044: تفكيك أصناف من فاتورة المخزن وقت الاعتماد (طلب المستخدم 17/12).
--  * المحاسب وهو بيعتمد فاتورة مخزن يقدر «يفكّك» صنف كله أو جزء من كميته: الجزء ده مش مبيع،
--    فمبيتحسبش على العميل ومبينقصش من المخزون (مفيش stock_moves)، وبيتسجل إنه «لسه مع المندوب» بسبب.
--  * المحاسب هو اللي يسجل رجوعه للمخزن (كله أو جزء)، أو يقفله بسبب (مثلا اتباع في فاتورة تانية).
--  * مفيش مسح: كل حركة بتتسجل في held_item_events بتاريخها واسم اللي عملها.
create table if not exists public.held_items (
  id bigserial primary key,
  invoice_id bigint references public.invoices(id),        -- الفاتورة اللي اتعتمدت
  src_invoice_id bigint references public.invoices(id),    -- فاتورة المخزن اللي الصنف كان فيها
  product_id int not null references public.products(id),
  qty numeric not null check (qty > 0),
  price numeric not null default 0,
  driver_id int references public.people(id),
  customer_id int references public.customers(id),
  reason text not null,
  returned_qty numeric not null default 0,
  closed_qty numeric not null default 0,
  status text not null default 'open' check (status in ('open','done')),
  biz_date date not null default public.cairo_today(),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists held_items_open on public.held_items(status, driver_id);

create table if not exists public.held_item_events (
  id bigserial primary key,
  held_id bigint not null references public.held_items(id),
  kind text not null check (kind in ('return','close')),   -- return = رجع المخزن، close = اتقفل بسبب
  qty numeric not null check (qty > 0),
  notes text,
  created_by uuid default auth.uid(),
  created_by_name text,
  created_at timestamptz not null default now()
);

drop trigger if exists held_items_audit on public.held_items;
drop trigger if exists held_items_nodelete on public.held_items;
drop trigger if exists held_item_events_nodelete on public.held_item_events;
create trigger held_items_audit after insert or update on public.held_items for each row execute function public.audit_trigger();
create trigger held_items_nodelete before delete on public.held_items for each row execute function public.no_delete();
create trigger held_item_events_nodelete before delete or update on public.held_item_events for each row execute function public.no_delete();

-- القراية بس من البرنامج؛ الإضافة والتعديل من الدوال (approve_invoice و settle_held_item)
alter table public.held_items enable row level security;
alter table public.held_item_events enable row level security;
grant select on public.held_items, public.held_item_events to authenticated;
drop policy if exists r_held on public.held_items;
drop policy if exists r_held_ev on public.held_item_events;
create policy r_held on public.held_items for select to authenticated using (public.has_role('manager','accountant','gm'));
create policy r_held_ev on public.held_item_events for select to authenticated using (public.has_role('manager','accountant','gm'));

-- تسجيل رجوع/قفل صنف متفكك (كله أو جزء)
create or replace function public.settle_held_item(p_id bigint, p_qty numeric, p_kind text, p_notes text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare h record; rem numeric;
begin
  perform public.require_role('accountant','manager');
  if p_kind not in ('return','close') then raise exception 'نوع العملية غلط'; end if;
  if p_kind = 'close' and coalesce(trim(p_notes),'') = '' then raise exception 'اكتب السبب'; end if;
  select * into h from held_items where id = p_id for update;
  if not found then raise exception 'الصنف ده مش موجود'; end if;
  rem := h.qty - h.returned_qty - h.closed_qty;
  if h.status = 'done' or rem <= 0 then raise exception 'الصنف ده اتقفل قبل كده'; end if;
  if coalesce(p_qty,0) <= 0 then raise exception 'اكتب الكمية'; end if;
  if p_qty > rem then raise exception 'الكمية أكبر من اللي لسه مع المندوب (%)', rem; end if;
  insert into held_item_events(held_id, kind, qty, notes, created_by_name)
  values (p_id, p_kind, p_qty, nullif(trim(p_notes),''), (select full_name from profiles where id = auth.uid()));
  update held_items set returned_qty = returned_qty + case when p_kind = 'return' then p_qty else 0 end,
                        closed_qty = closed_qty + case when p_kind = 'close' then p_qty else 0 end,
                        status = case when rem - p_qty <= 0 then 'done' else 'open' end
   where id = p_id;
  return jsonb_build_object('id', p_id, 'left', rem - p_qty);
end $$;
revoke all on function public.settle_held_item(bigint, numeric, text, text) from public, anon;
grant execute on function public.settle_held_item(bigint, numeric, text, text) to authenticated;

-- approve_invoice: نفس 035 بالظبط + تسجيل الأصناف المتفككة (p->'held') قبل ما ترجع
create or replace function public.approve_invoice(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare iid bigint; ino bigint; ln jsonb; mid bigint; pr record; st text; paid numeric; cu uuid; bd date; at timestamptz;
begin
  perform public.require_role('accountant','manager');
  cu := nullif(p->>'client_uid','')::uuid;
  if cu is not null then
    select id, invoice_no into iid, ino from invoices where approve_uid = cu;
    if found then return jsonb_build_object('id', iid, 'invoice_no', ino, 'dup', true); end if;
  end if;
  bd := least(coalesce(nullif(p->>'offline_day','')::date, cairo_today()), cairo_today());
  if bd < cairo_today() - 7 then bd := cairo_today(); end if;
  if public.is_month_closed(bd) then raise exception 'الشهر بتاع يوم % اتقفل، ومينفعش تتعتمد فيه فواتير', bd; end if;
  at := least(coalesce(nullif(p->>'offline_at','')::timestamptz, now()), now());
  if at < now() - interval '8 days' then at := now(); end if;
  if jsonb_array_length(coalesce(p->'lines','[]')) = 0 then raise exception 'الفاتورة فاضية'; end if;
  if coalesce(trim(p->>'approver_name'),'') = '' then raise exception 'اختار اسم المحاسب الشغال'; end if;
  paid := coalesce((p->>'paid')::numeric, 0);
  if paid < 0 then raise exception 'المدفوع مينفعش يبقى بالسالب'; end if;
  if jsonb_array_length(coalesce(p->'held','[]')) > 0 and nullif(p->>'driver_id','') is null then
    raise exception 'الأصناف المتفككة لازم تتسجل على مندوب: اختار المندوب';
  end if;
  iid := (p->>'id')::bigint;

  if iid is not null then
    select status into st from invoices where id = iid for update;
    if st is distinct from 'pending' then raise exception 'الفاتورة دي مش مستنية اعتماد (اتعتمدت أو اتلغت أو اتسحبت من جهاز تاني)'; end if;
    update invoice_lines set active = false where invoice_id = iid and active;
    update invoices set customer_id = (p->>'customer_id')::int,
                        driver_id = (p->>'driver_id')::int,
                        rep_id = coalesce((p->>'rep_id')::int, rep_id),
                        discount = coalesce((p->>'discount')::numeric, 0),
                        notes = p->>'notes',
                        sale_type = coalesce(nullif(p->>'sale_type',''), sale_type)
     where id = iid;
  else
    insert into invoices(customer_id, driver_id, rep_id, discount, notes, source, status, sale_type)
    values ((p->>'customer_id')::int, (p->>'driver_id')::int,
            coalesce((p->>'rep_id')::int, (select rep_id from customers where id = (p->>'customer_id')::int)),
            coalesce((p->>'discount')::numeric, 0), p->>'notes', 'accountant', 'pending',
            coalesce(nullif(p->>'sale_type',''), 'جملة'))
    returning id into iid;
  end if;

  for mid in select (x)::bigint from jsonb_array_elements_text(coalesce(p->'merge_ids','[]')) x loop
    if mid = iid then continue; end if;
    update invoices set status = 'merged', merged_into = iid where id = mid and status = 'pending';
    if not found then raise exception 'فاتورة المخزن رقم % مش متاحة للسحب', mid; end if;
  end loop;

  for ln in select * from jsonb_array_elements(p->'lines') loop
    select * into pr from products where id = (ln->>'product_id')::int;
    if not found then raise exception 'صنف مش موجود'; end if;
    insert into invoice_lines(invoice_id, product_id, qty, price, cost)
    values (iid, pr.id, (ln->>'qty')::numeric, (ln->>'price')::numeric, pr.wholesale_price);
    insert into stock_moves(product_id, warehouse_id, qty, ref_type, ref_id, move_date)
    values (pr.id, (select warehouse_id from invoices where id = iid), -(ln->>'qty')::numeric, 'sale', iid, bd);
  end loop;

  -- الأصناف المتفككة: مش مبيع (مفيش invoice_lines ولا stock_moves)، بتفضل «مع المندوب» لحد ما المحاسب يسجل رجوعها
  for ln in select * from jsonb_array_elements(coalesce(p->'held','[]')) loop
    if coalesce((ln->>'qty')::numeric, 0) <= 0 then continue; end if;
    insert into held_items(invoice_id, src_invoice_id, product_id, qty, price, driver_id, customer_id, reason, biz_date, created_at)
    values (iid, nullif(ln->>'src','')::bigint, (ln->>'product_id')::int, (ln->>'qty')::numeric, coalesce((ln->>'price')::numeric, 0),
            (p->>'driver_id')::int, (p->>'customer_id')::int, coalesce(nullif(trim(ln->>'reason'),''), 'اتفكت من الفاتورة'), bd, at);
  end loop;

  ino := nextval('invoice_no_seq');
  update invoices set status = 'approved', invoice_no = ino, biz_date = bd,
                      approved_by = auth.uid(), approved_at = at, approver_name = trim(p->>'approver_name'), approve_uid = cu
   where id = iid;

  update bookings set status = 'invoiced', invoice_id = iid
   where id in (select (x)::bigint from jsonb_array_elements_text(coalesce(p->'booking_ids','[]')) x)
     and status = 'open';

  if paid > 0 then
    insert into customer_payments(customer_id, amount, kind, method, invoice_id, account_id, notes, pay_date)
    values ((p->>'customer_id')::int, paid, 'payment', coalesce(nullif(p->>'pay_method',''), 'cash'), iid, nullif(p->>'pay_account','')::int,
            'دفع مع فاتورة رقم ' || ino, bd);
  end if;

  if cu is not null then
    insert into audit_log(user_id, user_name, table_name, row_id, action, new_data)
    values (auth.uid(), (select full_name from profiles where id = auth.uid()), 'invoices', iid::text, 'OFFLINE_APPROVE',
            jsonb_build_object('offline_at', at, 'uploaded_at', now(), 'invoice_no', ino));
  end if;
  return jsonb_build_object('id', iid, 'invoice_no', ino);
end $$;
