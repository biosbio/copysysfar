-- Initial Supabase/PostgreSQL schema. Apply only to a fresh local project.
create extension if not exists pgcrypto;

create type public.tenant_status as enum ('active','suspended','closed');
create type public.member_role as enum ('owner','admin','manager','pharmacist','cashier','viewer');
create type public.member_status as enum ('active','invited','suspended');
create type public.payment_method as enum ('cash','card','orange_money','mobile_money');
create type public.sale_status as enum ('completed','voided','pending_review');

create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$'),
  legal_name text not null, display_name text not null,
  country_code char(2) not null default 'GW',
  currency char(3) not null default 'XOF' check (currency = 'XOF'),
  status public.tenant_status not null default 'active',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.tenant_branding (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  logo_path text, pharmacy_photo_path text,
  primary_color text not null default '#087f5b' check (primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  secondary_color text not null default '#12332b' check (secondary_color ~ '^#[0-9A-Fa-f]{6}$'),
  receipt_footer text, updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
create table public.stores (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
  code text not null, name text not null, tax_id text, address text, phone text, is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(tenant_id,id), unique(tenant_id,code)
);
create table public.tenant_members (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.member_role not null default 'viewer', status public.member_status not null default 'active',
  store_id uuid, display_name text not null default '', created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(), primary key(tenant_id,user_id),
  foreign key(tenant_id,store_id) references public.stores(tenant_id,id) on delete restrict
);
create index tenant_members_user_idx on public.tenant_members(user_id,status);

create table public.products (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
  sku text, barcode text, name text not null, description text, category text,
  requires_prescription boolean not null default false, is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(tenant_id,id), unique(tenant_id,sku)
);
create index products_barcode_idx on public.products(tenant_id,barcode) where barcode is not null;
create index products_name_idx on public.products(tenant_id,lower(name));
create table public.product_lots (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
  product_id uuid not null, lot_code text not null, expiry_date date,
  purchase_price_xof bigint not null check(purchase_price_xof >= 0), created_at timestamptz not null default now(),
  unique(tenant_id,id), unique(tenant_id,product_id,id), unique(tenant_id,product_id,lot_code),
  foreign key(tenant_id,product_id) references public.products(tenant_id,id) on delete cascade
);
create index product_lots_expiry_idx on public.product_lots(tenant_id,expiry_date);
create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
  store_id uuid not null, product_id uuid not null, lot_id uuid,
  movement_type text not null check(movement_type in ('opening','purchase','sale','return','adjustment','transfer_in','transfer_out','void')),
  quantity_delta integer not null check(quantity_delta <> 0), reason text, reference_type text, reference_id uuid,
  created_by uuid not null references auth.users(id) on delete restrict, created_at timestamptz not null default now(),
  foreign key(tenant_id,store_id) references public.stores(tenant_id,id) on delete restrict,
  foreign key(tenant_id,product_id) references public.products(tenant_id,id) on delete restrict,
  foreign key(tenant_id,product_id,lot_id) references public.product_lots(tenant_id,product_id,id) on delete restrict
);
create index inventory_stock_lookup on public.inventory_movements(tenant_id,store_id,product_id,lot_id,created_at desc);

create table public.customers (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
  display_name text not null, phone text, email text, birth_date date,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(tenant_id,id)
);
create index customers_name_idx on public.customers(tenant_id,lower(display_name));
create table public.suppliers (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null, contact_name text, phone text, email text, tax_id text, is_active boolean not null default true,
  created_at timestamptz not null default now(), unique(tenant_id,id)
);
create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
  store_id uuid not null, supplier_id uuid not null,
  status text not null check(status in ('draft','ordered','partially_received','received','cancelled')),
  ordered_at timestamptz, received_at timestamptz, created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(), unique(tenant_id,id),
  foreign key(tenant_id,store_id) references public.stores(tenant_id,id) on delete restrict,
  foreign key(tenant_id,supplier_id) references public.suppliers(tenant_id,id) on delete restrict
);
create table public.purchase_order_items (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null, order_id uuid not null,
  product_id uuid not null, lot_id uuid, quantity_ordered integer not null check(quantity_ordered > 0),
  quantity_received integer not null default 0 check(quantity_received >= 0 and quantity_received <= quantity_ordered),
  unit_cost_xof bigint not null check(unit_cost_xof >= 0),
  foreign key(tenant_id,order_id) references public.purchase_orders(tenant_id,id) on delete cascade,
  foreign key(tenant_id,product_id) references public.products(tenant_id,id) on delete restrict,
  foreign key(tenant_id,product_id,lot_id) references public.product_lots(tenant_id,product_id,id) on delete restrict
);

create table public.sales (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
  store_id uuid not null, local_operation_id uuid not null, terminal_id text not null,
  status public.sale_status not null default 'completed', seller_id uuid not null references auth.users(id) on delete restrict,
  customer_id uuid, subtotal_xof bigint not null check(subtotal_xof >= 0),
  discount_xof bigint not null default 0 check(discount_xof >= 0), total_xof bigint not null check(total_xof >= 0),
  sold_at timestamptz not null, created_at timestamptz not null default now(),
  voided_at timestamptz, voided_by uuid references auth.users(id) on delete restrict, void_reason text,
  unique(tenant_id,id), unique(tenant_id,terminal_id,local_operation_id),
  foreign key(tenant_id,store_id) references public.stores(tenant_id,id) on delete restrict,
  foreign key(tenant_id,customer_id) references public.customers(tenant_id,id) on delete restrict
);
create index sales_tenant_date_idx on public.sales(tenant_id,sold_at desc);
create index sales_store_date_idx on public.sales(tenant_id,store_id,sold_at desc);
create table public.sale_items (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null, sale_id uuid not null,
  product_id uuid not null, lot_id uuid, product_name_snapshot text not null, barcode_snapshot text,
  quantity integer not null check(quantity > 0), unit_price_xof bigint not null check(unit_price_xof >= 0),
  discount_xof bigint not null default 0 check(discount_xof >= 0), line_total_xof bigint not null check(line_total_xof >= 0),
  foreign key(tenant_id,sale_id) references public.sales(tenant_id,id) on delete restrict,
  foreign key(tenant_id,product_id) references public.products(tenant_id,id) on delete restrict,
  foreign key(tenant_id,product_id,lot_id) references public.product_lots(tenant_id,product_id,id) on delete restrict
);
create index sale_items_product_idx on public.sale_items(tenant_id,product_id);
create table public.sale_payments (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null, sale_id uuid not null,
  method public.payment_method not null, amount_xof bigint not null check(amount_xof > 0),
  provider_label text, reference text, card_approval_code text,
  manually_confirmed_by uuid not null references auth.users(id) on delete restrict,
  manually_confirmed_at timestamptz not null, created_at timestamptz not null default now(),
  foreign key(tenant_id,sale_id) references public.sales(tenant_id,id) on delete restrict
);
create index sale_payments_sale_idx on public.sale_payments(tenant_id,sale_id);
create table public.cash_sessions (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
  store_id uuid not null, opened_by uuid not null references auth.users(id) on delete restrict,
  opened_at timestamptz not null default now(), opening_balance_xof bigint not null default 0 check(opening_balance_xof >= 0),
  closed_by uuid references auth.users(id) on delete restrict, closed_at timestamptz,
  counted_total_xof bigint check(counted_total_xof >= 0), notes text,
  foreign key(tenant_id,store_id) references public.stores(tenant_id,id) on delete restrict,
  check((closed_at is null) = (closed_by is null))
);
create table public.audit_logs (
  id bigint generated always as identity primary key, tenant_id uuid not null references public.tenants(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null, action text not null, entity_type text not null,
  entity_id text, reason text, before_data jsonb, after_data jsonb, occurred_at timestamptz not null default now()
);
create index audit_logs_tenant_time_idx on public.audit_logs(tenant_id,occurred_at desc);
create table public.sync_operations (
  tenant_id uuid not null references public.tenants(id) on delete cascade, operation_id uuid not null,
  terminal_id text not null, actor_id uuid not null references auth.users(id) on delete restrict,
  operation_type text not null, payload_hash text not null, result jsonb, received_at timestamptz not null default now(),
  primary key(tenant_id,operation_id)
);

-- SECURITY DEFINER functions use a fixed search_path to avoid object shadowing.
create or replace function public.is_tenant_member(target_tenant uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.tenant_members m where m.tenant_id=target_tenant
    and m.user_id=(select auth.uid()) and m.status='active');
$$;
create or replace function public.has_tenant_role(target_tenant uuid, allowed public.member_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.tenant_members m where m.tenant_id=target_tenant
    and m.user_id=(select auth.uid()) and m.status='active' and m.role=any(allowed));
$$;
revoke all on function public.is_tenant_member(uuid) from public;
revoke all on function public.has_tenant_role(uuid,public.member_role[]) from public;
grant execute on function public.is_tenant_member(uuid) to authenticated;
grant execute on function public.has_tenant_role(uuid,public.member_role[]) to authenticated;

create or replace function public.bootstrap_tenant(tenant_slug text, pharmacy_name text, owner_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare new_id uuid; current_uid uuid := auth.uid();
begin
  if current_uid is null then raise exception 'Authentication required'; end if;
  if exists(select 1 from public.tenant_members where user_id=current_uid and status='active') then
    raise exception 'User already belongs to a tenant';
  end if;
  insert into public.tenants(slug,legal_name,display_name)
    values(lower(trim(tenant_slug)),trim(pharmacy_name),trim(pharmacy_name)) returning id into new_id;
  insert into public.tenant_branding(tenant_id) values(new_id);
  insert into public.tenant_members(tenant_id,user_id,role,status,display_name)
    values(new_id,current_uid,'owner','active',trim(owner_name));
  return new_id;
end;
$$;
revoke all on function public.bootstrap_tenant(text,text,text) from public;
grant execute on function public.bootstrap_tenant(text,text,text) to authenticated;

alter table public.tenants enable row level security;
alter table public.tenant_branding enable row level security;
alter table public.tenant_members enable row level security;
alter table public.stores enable row level security;
alter table public.products enable row level security;
alter table public.product_lots enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.customers enable row level security;
alter table public.suppliers enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.purchase_order_items enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.sale_payments enable row level security;
alter table public.cash_sessions enable row level security;
alter table public.audit_logs enable row level security;
alter table public.sync_operations enable row level security;

create policy tenant_read on public.tenants for select to authenticated using(public.is_tenant_member(id));
create policy tenant_update on public.tenants for update to authenticated
  using(public.has_tenant_role(id,array['owner','admin']::public.member_role[]))
  with check(public.has_tenant_role(id,array['owner','admin']::public.member_role[]));
create policy branding_read on public.tenant_branding for select to authenticated using(public.is_tenant_member(tenant_id));
create policy branding_admin on public.tenant_branding for all to authenticated
  using(public.has_tenant_role(tenant_id,array['owner','admin']::public.member_role[]))
  with check(public.has_tenant_role(tenant_id,array['owner','admin']::public.member_role[]));
create policy members_read on public.tenant_members for select to authenticated
  using(user_id=(select auth.uid()) or public.has_tenant_role(tenant_id,array['owner','admin']::public.member_role[]));
-- Membership writes are intentionally unavailable to browser clients. Invite and
-- role-change RPCs must validate the actor and cannot let an admin promote themself.

create policy stores_read on public.stores for select to authenticated using(public.is_tenant_member(tenant_id));
create policy stores_write on public.stores for all to authenticated
  using(public.has_tenant_role(tenant_id,array['owner','admin','manager']::public.member_role[]))
  with check(public.has_tenant_role(tenant_id,array['owner','admin','manager']::public.member_role[]));
create policy products_read on public.products for select to authenticated using(public.is_tenant_member(tenant_id));
create policy products_write on public.products for all to authenticated
  using(public.has_tenant_role(tenant_id,array['owner','admin','manager']::public.member_role[]))
  with check(public.has_tenant_role(tenant_id,array['owner','admin','manager']::public.member_role[]));
create policy lots_read on public.product_lots for select to authenticated using(public.is_tenant_member(tenant_id));
create policy lots_write on public.product_lots for all to authenticated
  using(public.has_tenant_role(tenant_id,array['owner','admin','manager']::public.member_role[]))
  with check(public.has_tenant_role(tenant_id,array['owner','admin','manager']::public.member_role[]));
create policy movements_read on public.inventory_movements for select to authenticated using(public.is_tenant_member(tenant_id));
create policy movements_insert on public.inventory_movements for insert to authenticated
  with check(public.has_tenant_role(tenant_id,array['owner','admin','manager']::public.member_role[]));
create policy customers_read on public.customers for select to authenticated using(public.is_tenant_member(tenant_id));
create policy customers_write on public.customers for all to authenticated
  using(public.has_tenant_role(tenant_id,array['owner','admin','manager','pharmacist','cashier']::public.member_role[]))
  with check(public.has_tenant_role(tenant_id,array['owner','admin','manager','pharmacist','cashier']::public.member_role[]));
create policy suppliers_read on public.suppliers for select to authenticated
  using(public.has_tenant_role(tenant_id,array['owner','admin','manager']::public.member_role[]));
create policy suppliers_write on public.suppliers for all to authenticated
  using(public.has_tenant_role(tenant_id,array['owner','admin','manager']::public.member_role[]))
  with check(public.has_tenant_role(tenant_id,array['owner','admin','manager']::public.member_role[]));
create policy orders_read on public.purchase_orders for select to authenticated
  using(public.has_tenant_role(tenant_id,array['owner','admin','manager']::public.member_role[]));
create policy orders_write on public.purchase_orders for all to authenticated
  using(public.has_tenant_role(tenant_id,array['owner','admin','manager']::public.member_role[]))
  with check(public.has_tenant_role(tenant_id,array['owner','admin','manager']::public.member_role[]));
create policy order_items_read on public.purchase_order_items for select to authenticated
  using(public.has_tenant_role(tenant_id,array['owner','admin','manager']::public.member_role[]));
create policy order_items_write on public.purchase_order_items for all to authenticated
  using(public.has_tenant_role(tenant_id,array['owner','admin','manager']::public.member_role[]))
  with check(public.has_tenant_role(tenant_id,array['owner','admin','manager']::public.member_role[]));
create policy sales_read on public.sales for select to authenticated
  using(public.has_tenant_role(tenant_id,array['owner','admin','manager','pharmacist','cashier']::public.member_role[]));
create policy sales_insert on public.sales for insert to authenticated
  with check(seller_id=(select auth.uid()) and public.has_tenant_role(tenant_id,array['owner','admin','manager','pharmacist','cashier']::public.member_role[]));
create policy sales_update on public.sales for update to authenticated
  using(public.has_tenant_role(tenant_id,array['owner','admin','manager']::public.member_role[]))
  with check(public.has_tenant_role(tenant_id,array['owner','admin','manager']::public.member_role[]));
create policy sale_items_read on public.sale_items for select to authenticated
  using(public.has_tenant_role(tenant_id,array['owner','admin','manager','pharmacist','cashier']::public.member_role[]));
create policy sale_items_insert on public.sale_items for insert to authenticated
  with check(public.has_tenant_role(tenant_id,array['owner','admin','manager','pharmacist','cashier']::public.member_role[]));
create policy payments_read on public.sale_payments for select to authenticated
  using(public.has_tenant_role(tenant_id,array['owner','admin','manager','pharmacist','cashier']::public.member_role[]));
create policy payments_insert on public.sale_payments for insert to authenticated
  with check(manually_confirmed_by=(select auth.uid()) and public.has_tenant_role(tenant_id,array['owner','admin','manager','pharmacist','cashier']::public.member_role[]));
create policy cash_read on public.cash_sessions for select to authenticated
  using(public.has_tenant_role(tenant_id,array['owner','admin','manager']::public.member_role[]));
create policy cash_write on public.cash_sessions for all to authenticated
  using(public.has_tenant_role(tenant_id,array['owner','admin','manager']::public.member_role[]))
  with check(public.has_tenant_role(tenant_id,array['owner','admin','manager']::public.member_role[]));
create policy audit_read on public.audit_logs for select to authenticated
  using(public.has_tenant_role(tenant_id,array['owner','admin']::public.member_role[]));
create policy audit_insert on public.audit_logs for insert to authenticated
  with check(actor_id=(select auth.uid()) and public.is_tenant_member(tenant_id));
create policy sync_read on public.sync_operations for select to authenticated
  using(actor_id=(select auth.uid()) and public.is_tenant_member(tenant_id));
create policy sync_insert on public.sync_operations for insert to authenticated
  with check(actor_id=(select auth.uid()) and public.is_tenant_member(tenant_id));

grant select on all tables in schema public to authenticated;
grant insert,update on public.tenant_branding,public.stores,public.products,public.product_lots,
  public.customers,public.suppliers,public.purchase_orders,public.purchase_order_items,
  public.cash_sessions,public.tenants to authenticated;
-- Sales, payments, stock movements, audit records, sync receipts and memberships
-- are append/transaction controlled. Add narrow RPCs before granting writes.
