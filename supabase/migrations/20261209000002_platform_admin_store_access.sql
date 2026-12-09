-- Platform-wide operators are maintained outside tenant memberships.
create table public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.platform_admins enable row level security;
create policy platform_admin_self_read on public.platform_admins
  for select to authenticated using (user_id = (select auth.uid()));
grant select on public.platform_admins to authenticated;

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.platform_admins p where p.user_id = (select auth.uid()));
$$;
revoke all on function public.is_platform_admin() from public;
grant execute on function public.is_platform_admin() to authenticated;

create or replace function public.has_store_role(target_tenant uuid, target_store uuid, allowed public.member_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_platform_admin() or exists(
    select 1 from public.tenant_members m
    where m.tenant_id = target_tenant
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.role = any(allowed)
      and (m.role = 'owner' or m.store_id is null or m.store_id = target_store)
  );
$$;
revoke all on function public.has_store_role(uuid,uuid,public.member_role[]) from public;
grant execute on function public.has_store_role(uuid,uuid,public.member_role[]) to authenticated;

create or replace function public.has_sale_store_role(target_tenant uuid, target_sale uuid, allowed public.member_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(
    select 1 from public.sales s
    where s.id = target_sale and s.tenant_id = target_tenant
      and public.has_store_role(s.tenant_id, s.store_id, allowed)
  );
$$;
revoke all on function public.has_sale_store_role(uuid,uuid,public.member_role[]) from public;
grant execute on function public.has_sale_store_role(uuid,uuid,public.member_role[]) to authenticated;

drop policy tenant_read on public.tenants;
create policy tenant_read on public.tenants for select to authenticated
  using (public.is_platform_admin() or public.is_tenant_member(id));
drop policy tenant_update on public.tenants;
create policy tenant_update on public.tenants for update to authenticated
  using (public.is_platform_admin() or public.has_tenant_role(id,array['owner']::public.member_role[]))
  with check (public.is_platform_admin() or public.has_tenant_role(id,array['owner']::public.member_role[]));

drop policy branding_read on public.tenant_branding;
create policy branding_read on public.tenant_branding for select to authenticated
  using (public.is_platform_admin() or public.is_tenant_member(tenant_id));
drop policy branding_admin on public.tenant_branding;
create policy branding_admin on public.tenant_branding for all to authenticated
  using (public.is_platform_admin() or public.has_tenant_role(tenant_id,array['owner']::public.member_role[]))
  with check (public.is_platform_admin() or public.has_tenant_role(tenant_id,array['owner']::public.member_role[]));

drop policy members_read on public.tenant_members;
create policy members_read on public.tenant_members for select to authenticated
  using (user_id=(select auth.uid()) or public.is_platform_admin()
    or public.has_tenant_role(tenant_id,array['owner','admin']::public.member_role[]));

drop policy stores_read on public.stores;
create policy stores_read on public.stores for select to authenticated
  using (public.is_platform_admin() or public.is_tenant_member(tenant_id));
drop policy stores_write on public.stores;
create policy stores_write on public.stores for all to authenticated
  using (public.has_store_role(tenant_id,id,array['owner','admin','manager']::public.member_role[]))
  with check (public.is_platform_admin()
    or public.has_tenant_role(tenant_id,array['owner']::public.member_role[])
    or public.has_store_role(tenant_id,id,array['admin','manager']::public.member_role[]));

drop policy movements_insert on public.inventory_movements;
create policy movements_insert on public.inventory_movements for insert to authenticated
  with check (public.has_store_role(tenant_id,store_id,array['owner','admin','manager']::public.member_role[]));

drop policy orders_read on public.purchase_orders;
create policy orders_read on public.purchase_orders for select to authenticated
  using (public.has_store_role(tenant_id,store_id,array['owner','admin','manager']::public.member_role[]));
drop policy orders_write on public.purchase_orders;
create policy orders_write on public.purchase_orders for all to authenticated
  using (public.has_store_role(tenant_id,store_id,array['owner','admin','manager']::public.member_role[]))
  with check (public.has_store_role(tenant_id,store_id,array['owner','admin','manager']::public.member_role[]));

drop policy sales_read on public.sales;
create policy sales_read on public.sales for select to authenticated
  using (public.has_store_role(tenant_id,store_id,array['owner','admin','manager','pharmacist','cashier']::public.member_role[]));
drop policy sales_insert on public.sales;
create policy sales_insert on public.sales for insert to authenticated
  with check (seller_id=(select auth.uid())
    and public.has_store_role(tenant_id,store_id,array['owner','admin','manager','pharmacist','cashier']::public.member_role[]));
drop policy sales_update on public.sales;
create policy sales_update on public.sales for update to authenticated
  using (public.has_store_role(tenant_id,store_id,array['owner','admin','manager']::public.member_role[]))
  with check (public.has_store_role(tenant_id,store_id,array['owner','admin','manager']::public.member_role[]));

drop policy sale_items_read on public.sale_items;
create policy sale_items_read on public.sale_items for select to authenticated
  using (public.has_sale_store_role(tenant_id,sale_id,array['owner','admin','manager','pharmacist','cashier']::public.member_role[]));
drop policy sale_items_insert on public.sale_items;
create policy sale_items_insert on public.sale_items for insert to authenticated
  with check (public.has_sale_store_role(tenant_id,sale_id,array['owner','admin','manager','pharmacist','cashier']::public.member_role[]));

drop policy payments_read on public.sale_payments;
create policy payments_read on public.sale_payments for select to authenticated
  using (public.has_sale_store_role(tenant_id,sale_id,array['owner','admin','manager','pharmacist','cashier']::public.member_role[]));
drop policy payments_insert on public.sale_payments;
create policy payments_insert on public.sale_payments for insert to authenticated
  with check (manually_confirmed_by=(select auth.uid())
    and public.has_sale_store_role(tenant_id,sale_id,array['owner','admin','manager','pharmacist','cashier']::public.member_role[]));

drop policy cash_read on public.cash_sessions;
create policy cash_read on public.cash_sessions for select to authenticated
  using (public.has_store_role(tenant_id,store_id,array['owner','admin','manager']::public.member_role[]));
drop policy cash_write on public.cash_sessions;
create policy cash_write on public.cash_sessions for all to authenticated
  using (public.has_store_role(tenant_id,store_id,array['owner','admin','manager']::public.member_role[]))
  with check (public.has_store_role(tenant_id,store_id,array['owner','admin','manager']::public.member_role[]));

-- Give the SaaS operator account global permissions, separate from tenant owner.
insert into public.platform_admins(user_id)
select id from auth.users where lower(email) = 'moi7-@hotmail.com'
on conflict (user_id) do nothing;

create or replace function public.platform_create_tenant(tenant_slug text, pharmacy_name text, owner_email text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
  new_store_id uuid;
  owner_id uuid;
begin
  if not public.is_platform_admin() then raise exception 'Platform administrator required'; end if;
  select u.id into owner_id from auth.users u where lower(u.email) = lower(trim(owner_email));
  if owner_id is null then raise exception 'Owner account is not registered'; end if;
  if exists(select 1 from public.tenant_members m where m.user_id=owner_id and m.status='active') then
    raise exception 'Owner already belongs to a pharmacy';
  end if;
  insert into public.tenants(slug,legal_name,display_name)
    values(lower(trim(tenant_slug)),trim(pharmacy_name),trim(pharmacy_name)) returning id into new_id;
  insert into public.tenant_branding(tenant_id) values(new_id);
  insert into public.stores(tenant_id,code,name) values(new_id,'principal',trim(pharmacy_name)) returning id into new_store_id;
  insert into public.tenant_members(tenant_id,user_id,role,status,store_id,display_name)
    values(new_id,owner_id,'owner','active',new_store_id,split_part(trim(owner_email),'@',1));
  return new_id;
end;
$$;
revoke all on function public.platform_create_tenant(text,text,text) from public;
grant execute on function public.platform_create_tenant(text,text,text) to authenticated;

create or replace function public.link_tenant_member(target_tenant uuid, target_store uuid, member_email text, member_role public.member_role)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid := auth.uid();
  target_user uuid;
  existing_role public.member_role;
begin
  if actor_id is null then raise exception 'Authentication required'; end if;
  if not public.is_platform_admin()
     and not public.has_tenant_role(target_tenant,array['owner','admin']::public.member_role[]) then
    raise exception 'Tenant administrator required';
  end if;
  if member_role not in ('admin','manager','pharmacist','cashier','viewer') then
    raise exception 'This role cannot be assigned';
  end if;
  if not exists(select 1 from public.stores s where s.id=target_store and s.tenant_id=target_tenant) then
    raise exception 'Store does not belong to this pharmacy';
  end if;
  select u.id into target_user from auth.users u where lower(u.email)=lower(trim(member_email));
  if target_user is null then raise exception 'This email has no registered account'; end if;
  if exists(select 1 from public.tenant_members m where m.user_id=target_user and m.tenant_id<>target_tenant and m.status='active') then
    raise exception 'This account already belongs to another pharmacy';
  end if;
  select m.role into existing_role from public.tenant_members m
    where m.tenant_id=target_tenant and m.user_id=target_user;
  if existing_role = 'owner' then raise exception 'The pharmacy owner role cannot be changed here'; end if;
  insert into public.tenant_members(tenant_id,user_id,role,status,store_id,display_name)
    values(target_tenant,target_user,member_role,'active',target_store,split_part(trim(member_email),'@',1))
  on conflict (tenant_id,user_id) do update
    set role=excluded.role,status='active',store_id=excluded.store_id,updated_at=now();
  return target_user;
end;
$$;
revoke all on function public.link_tenant_member(uuid,uuid,text,public.member_role) from public;
grant execute on function public.link_tenant_member(uuid,uuid,text,public.member_role) to authenticated;

create or replace function public.list_tenant_members(target_tenant uuid)
returns table(user_id uuid,email text,display_name text,role public.member_role,store_id uuid,status public.member_status)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_admin()
     and not public.has_tenant_role(target_tenant,array['owner','admin']::public.member_role[]) then
    raise exception 'Tenant administrator required';
  end if;
  return query
    select m.user_id,u.email::text,m.display_name,m.role,m.store_id,m.status
    from public.tenant_members m join auth.users u on u.id=m.user_id
    where m.tenant_id=target_tenant order by m.created_at;
end;
$$;
revoke all on function public.list_tenant_members(uuid) from public;
grant execute on function public.list_tenant_members(uuid) to authenticated;
