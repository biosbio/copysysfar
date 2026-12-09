-- Apply store assignment boundaries to child rows and operational history.
create or replace function public.has_purchase_order_store_role(target_tenant uuid, target_order uuid, allowed public.member_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(
    select 1 from public.purchase_orders p
    where p.id=target_order and p.tenant_id=target_tenant
      and public.has_store_role(p.tenant_id,p.store_id,allowed)
  );
$$;
revoke all on function public.has_purchase_order_store_role(uuid,uuid,public.member_role[]) from public;
grant execute on function public.has_purchase_order_store_role(uuid,uuid,public.member_role[]) to authenticated;

drop policy movements_read on public.inventory_movements;
create policy movements_read on public.inventory_movements for select to authenticated
  using (public.has_store_role(tenant_id,store_id,array['owner','admin','manager','pharmacist','cashier']::public.member_role[]));

drop policy order_items_read on public.purchase_order_items;
create policy order_items_read on public.purchase_order_items for select to authenticated
  using (public.has_purchase_order_store_role(tenant_id,order_id,array['owner','admin','manager']::public.member_role[]));
drop policy order_items_write on public.purchase_order_items;
create policy order_items_write on public.purchase_order_items for all to authenticated
  using (public.has_purchase_order_store_role(tenant_id,order_id,array['owner','admin','manager']::public.member_role[]))
  with check (public.has_purchase_order_store_role(tenant_id,order_id,array['owner','admin','manager']::public.member_role[]));

drop policy audit_read on public.audit_logs;
create policy audit_read on public.audit_logs for select to authenticated
  using (public.is_platform_admin() or public.has_tenant_role(tenant_id,array['owner']::public.member_role[]));
