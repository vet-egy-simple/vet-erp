-- =====================================================================
-- Vet ERP - المرحلة الأولى: الجداول الأساسية
-- قواعد: مفيش مسح نهائي، كل تعديل بيتسجل (قديم/جديد/مين/إمتى)،
-- الأرصدة (مخزون/مديونية) محسوبة من الحركات مش متخزنة.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- أدوات مساعدة ----------
create or replace function public.cairo_today() returns date
language sql stable as $$ select (now() at time zone 'Africa/Cairo')::date $$;

-- ---------- المستخدمين ----------
-- الأدوار: manager مدير، accountant محاسب، warehouse أمين مخزن،
--          bookings مسؤول حجوزات، crm متابعة وخدمة عملاء
create table public.profiles (
  id uuid primary key references auth.users(id),
  username text unique not null,
  full_name text not null,
  role text not null check (role in ('manager','accountant','warehouse','bookings','crm')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and active
$$;

create or replace function public.has_role(variadic roles text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() = any(roles), false)
$$;

-- ---------- سجل التعديلات ----------
create table public.audit_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  user_id uuid,
  user_name text,
  table_name text not null,
  row_id text,
  action text not null,       -- INSERT / UPDATE
  old_data jsonb,
  new_data jsonb
);

create or replace function public.audit_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
declare uname text;
begin
  select full_name into uname from public.profiles where id = auth.uid();
  insert into public.audit_log(user_id, user_name, table_name, row_id, action, old_data, new_data)
  values (auth.uid(), uname, tg_table_name,
          coalesce((case when tg_op = 'INSERT' then to_jsonb(new) else to_jsonb(old) end)->>'id', ''),
          tg_op,
          case when tg_op = 'INSERT' then null else to_jsonb(old) end,
          to_jsonb(new));
  return new;
end $$;

-- منع المسح النهائي في كل الجداول
create or replace function public.no_delete() returns trigger
language plpgsql as $$
begin
  raise exception 'المسح النهائي ممنوع. استخدم الإيقاف أو الإلغاء بدل المسح.';
end $$;

-- ---------- البيانات الأساسية ----------
create table public.warehouses (
  id serial primary key,
  name text unique not null,
  active boolean not null default true
);
insert into public.warehouses(name) values ('المخزن الرئيسي');

-- السواقين والمناديب والمحاسبين (أشخاص مش لازم يكون ليهم يوزر)
create table public.people (
  id serial primary key,
  kind text not null check (kind in ('driver','rep','accountant','employee')),
  name text not null,
  phone text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (kind, name)
);

create table public.vehicles (
  id serial primary key,
  name text unique not null,
  plate text,
  active boolean not null default true
);

create table public.products (
  id serial primary key,
  name text unique not null,
  company text,                     -- الشركة / الوكالة
  kind text not null default 'دواء' check (kind in ('دواء','مستلزمات','طيور','أخرى')),
  unit text default 'عبوة',
  sale_price numeric(14,2) not null default 0,       -- سعر البيع (ليستة البيع)
  wholesale_price numeric(14,2) not null default 0,  -- سعر الجملة / الشراء المعتمد
  min_qty numeric(12,3) not null default 0,          -- حد الطلب
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.customers (
  id serial primary key,
  name text not null,
  phone text,
  address text,
  line text check (line in ('بحري','قبلي')),
  rep_id int references public.people(id),
  opening_balance numeric(14,2) not null default 0,  -- رصيد افتتاحي (عليه +)
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (name, phone)
);

create table public.suppliers (
  id serial primary key,
  name text unique not null,
  phone text,
  opening_balance numeric(14,2) not null default 0,  -- علينا له +
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- الحجوزات (مسؤول الحجوزات) ----------
create table public.bookings (
  id bigserial primary key,
  booking_date date not null default (public.cairo_today() + 1),  -- يوم التسليم
  customer_id int not null references public.customers(id),
  driver_id int references public.people(id),
  notes text,
  status text not null default 'open' check (status in ('open','invoiced','cancelled')),
  invoice_id bigint,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create table public.booking_lines (
  id bigserial primary key,
  booking_id bigint not null references public.bookings(id),
  product_id int not null references public.products(id),
  qty numeric(12,3) not null check (qty > 0)
);

-- ---------- فواتير البيع ----------
-- pending: عملها أمين المخزن ومستنية المحاسب
-- approved: المحاسب اعتمدها (بتخصم المخزون وبتزود المديونية)
-- merged: اتسحبت جوه فاتورة تانية
-- cancelled: اتلغت (بسبب)
create table public.invoices (
  id bigserial primary key,
  invoice_no bigint unique,                 -- رقم مسلسل بيتحط عند الاعتماد
  customer_id int not null references public.customers(id),
  warehouse_id int not null default 1 references public.warehouses(id),
  driver_id int references public.people(id),
  rep_id int references public.people(id),
  status text not null default 'pending' check (status in ('pending','approved','merged','cancelled')),
  source text not null default 'warehouse' check (source in ('warehouse','accountant')),
  discount numeric(14,2) not null default 0 check (discount >= 0),
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  biz_date date,                            -- يوم البيع المحسوب في الأرباح (يوم الاعتماد)
  approved_by uuid,
  approver_name text,                       -- المحاسب اللي شغال (إبراهيم / عمر)
  approved_at timestamptz,
  merged_into bigint references public.invoices(id),
  cancel_reason text,
  delivered_ack_by uuid,                    -- استلام أمين المخزن لأي تعديل
  delivered_ack_at timestamptz
);
create sequence public.invoice_no_seq start 1;

create table public.invoice_lines (
  id bigserial primary key,
  invoice_id bigint not null references public.invoices(id),
  product_id int not null references public.products(id),
  qty numeric(12,3) not null check (qty > 0),
  price numeric(14,2) not null check (price >= 0),
  cost numeric(14,2),                        -- سعر الجملة لحظة الاعتماد (للربح)
  active boolean not null default true       -- false = سطر اتشال (بدل المسح)
);

-- ---------- فواتير الشراء ----------
create table public.purchases (
  id bigserial primary key,
  supplier_id int not null references public.suppliers(id),
  warehouse_id int not null default 1 references public.warehouses(id),
  supplier_invoice_no text,
  purchase_date date not null default public.cairo_today(),
  status text not null default 'posted' check (status in ('posted','cancelled')),
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  received_by uuid,            -- أمين المخزن: «أقر أنا ... استلمت»
  received_name text,
  received_at timestamptz,
  cancel_reason text
);
create table public.purchase_lines (
  id bigserial primary key,
  purchase_id bigint not null references public.purchases(id),
  product_id int not null references public.products(id),
  qty numeric(12,3) not null check (qty > 0),
  cost numeric(14,2) not null check (cost >= 0),
  expiry date,                -- أول يوم في شهر الصلاحية (إجباري للأدوية)
  batch text
);

-- ---------- طلبات تغيير سعر الجملة (المدير يعتمد) ----------
create table public.price_requests (
  id bigserial primary key,
  product_id int not null references public.products(id),
  purchase_id bigint references public.purchases(id),
  old_price numeric(14,2) not null,
  new_price numeric(14,2) not null,
  final_price numeric(14,2),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_by uuid default auth.uid(),
  requested_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz
);

-- ---------- حركات المخزون (مصدر الرصيد الوحيد) ----------
create table public.stock_moves (
  id bigserial primary key,
  at timestamptz not null default now(),
  move_date date not null default public.cairo_today(),
  product_id int not null references public.products(id),
  warehouse_id int not null references public.warehouses(id),
  qty numeric(12,3) not null,            -- + وارد / - منصرف
  ref_type text not null check (ref_type in ('opening','purchase','sale','return','adjust','cancel')),
  ref_id bigint,
  expiry date,
  batch text,
  note text,
  created_by uuid default auth.uid()
);
create index on public.stock_moves(product_id, warehouse_id);

-- ---------- حركات العملاء والموردين (تحصيل / سداد / خصم) ----------
create table public.customer_payments (
  id bigserial primary key,
  customer_id int not null references public.customers(id),
  pay_date date not null default public.cairo_today(),
  amount numeric(14,2) not null check (amount > 0),
  kind text not null default 'payment' check (kind in ('payment','discount')),  -- discount = خصم مسموح به (مصروف)
  collector_id int references public.people(id),   -- مندوب / سواق حصّل
  notes text,
  status text not null default 'posted' check (status in ('posted','cancelled')),
  cancel_reason text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create table public.supplier_payments (
  id bigserial primary key,
  supplier_id int not null references public.suppliers(id),
  pay_date date not null default public.cairo_today(),
  amount numeric(14,2) not null check (amount > 0),
  notes text,
  status text not null default 'posted' check (status in ('posted','cancelled')),
  cancel_reason text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

-- ---------- triggers: سجل + منع مسح ----------
do $$
declare t text;
begin
  foreach t in array array['profiles','warehouses','people','vehicles','products','customers','suppliers',
    'bookings','booking_lines','invoices','invoice_lines','purchases','purchase_lines','price_requests',
    'stock_moves','customer_payments','supplier_payments']
  loop
    execute format('create trigger %I_audit after insert or update on public.%I for each row execute function public.audit_trigger()', t, t);
    execute format('create trigger %I_nodelete before delete on public.%I for each row execute function public.no_delete()', t, t);
  end loop;
end $$;
create trigger audit_log_nodelete before delete or update on public.audit_log for each row execute function public.no_delete();
