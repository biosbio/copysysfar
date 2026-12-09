-- Inactive units remain editable but cannot transact or expose operational rows.
create or replace function public.can_operate_store(target_tenant uuid, target_store uuid, allowed public.member_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(
    select 1 from public.stores s
    where s.id=target_store and s.tenant_id=target_tenant and s.is_active
      and public.has_store_role(s.tenant_id,s.id,allowed)
  );
$$;
revoke all on function public.can_operate_store(uuid,uuid,public.member_role[]) from public;
grant execute on function public.can_operate_store(uuid,uuid,public.member_role[]) to authenticated;

create or replace function public.has_sale_store_role(target_tenant uuid, target_sale uuid, allowed public.member_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(
    select 1 from public.sales s
    where s.id=target_sale and s.tenant_id=target_tenant
      and public.can_operate_store(s.tenant_id,s.store_id,allowed)
  );
$$;
revoke all on function public.has_sale_store_role(uuid,uuid,public.member_role[]) from public;
grant execute on function public.has_sale_store_role(uuid,uuid,public.member_role[]) to authenticated;

create or replace function public.has_purchase_order_store_role(target_tenant uuid, target_order uuid, allowed public.member_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(
    select 1 from public.purchase_orders p
    where p.id=target_order and p.tenant_id=target_tenant
      and public.can_operate_store(p.tenant_id,p.store_id,allowed)
  );
$$;
revoke all on function public.has_purchase_order_store_role(uuid,uuid,public.member_role[]) from public;
grant execute on function public.has_purchase_order_store_role(uuid,uuid,public.member_role[]) to authenticated;

drop policy movements_read on public.inventory_movements;
create policy movements_read on public.inventory_movements for select to authenticated
  using (public.can_operate_store(tenant_id,store_id,array['owner','admin','manager','pharmacist','cashier']::public.member_role[]));
drop policy movements_insert on public.inventory_movements;
create policy movements_insert on public.inventory_movements for insert to authenticated
  with check (public.can_operate_store(tenant_id,store_id,array['owner','admin','manager']::public.member_role[]));

drop policy orders_read on public.purchase_orders;
create policy orders_read on public.purchase_orders for select to authenticated
  using (public.can_operate_store(tenant_id,store_id,array['owner','admin','manager']::public.member_role[]));
drop policy orders_write on public.purchase_orders;
create policy orders_write on public.purchase_orders for all to authenticated
  using (public.can_operate_store(tenant_id,store_id,array['owner','admin','manager']::public.member_role[]))
  with check (public.can_operate_store(tenant_id,store_id,array['owner','admin','manager']::public.member_role[]));

drop policy sales_read on public.sales;
create policy sales_read on public.sales for select to authenticated
  using (public.can_operate_store(tenant_id,store_id,array['owner','admin','manager','pharmacist','cashier']::public.member_role[]));
drop policy sales_insert on public.sales;
create policy sales_insert on public.sales for insert to authenticated
  with check (seller_id=(select auth.uid())
    and public.can_operate_store(tenant_id,store_id,array['owner','admin','manager','pharmacist','cashier']::public.member_role[]));
drop policy sales_update on public.sales;
create policy sales_update on public.sales for update to authenticated
  using (public.can_operate_store(tenant_id,store_id,array['owner','admin','manager']::public.member_role[]))
  with check (public.can_operate_store(tenant_id,store_id,array['owner','admin','manager']::public.member_role[]));

drop policy cash_read on public.cash_sessions;
create policy cash_read on public.cash_sessions for select to authenticated
  using (public.can_operate_store(tenant_id,store_id,array['owner','admin','manager']::public.member_role[]));
drop policy cash_write on public.cash_sessions;
create policy cash_write on public.cash_sessions for all to authenticated
  using (public.can_operate_store(tenant_id,store_id,array['owner','admin','manager']::public.member_role[]))
  with check (public.can_operate_store(tenant_id,store_id,array['owner','admin','manager']::public.member_role[]));
