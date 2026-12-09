-- General adjustments affect only unbatched stock; batch adjustments update both ledgers.
create or replace function public.adjust_inventory_stock(
  target_tenant uuid,
  target_store uuid,
  target_product uuid,
  quantity_delta integer,
  adjustment_reason text
)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  current_uid uuid := auth.uid();
  balance_before integer;
  balance_after integer;
  batch_total integer;
  product_label text;
begin
  if current_uid is null then raise exception 'Authentication required'; end if;
  if not public.can_operate_store(target_tenant,target_store,array['owner','admin','manager']::public.member_role[]) then
    raise exception 'Store manager role required';
  end if;
  if quantity_delta=0 then raise exception 'Adjustment quantity cannot be zero'; end if;
  if length(trim(coalesce(adjustment_reason,'')))<3 then raise exception 'A reason is required'; end if;
  select p.name into product_label from public.products p
    where p.id=target_product and p.tenant_id=target_tenant and p.is_active;
  if product_label is null then raise exception 'Active product not found'; end if;

  insert into public.inventory_balances(tenant_id,store_id,product_id,on_hand)
    values(target_tenant,target_store,target_product,0) on conflict do nothing;
  select b.on_hand into balance_before from public.inventory_balances b
    where b.tenant_id=target_tenant and b.store_id=target_store and b.product_id=target_product for update;
  select coalesce(sum(lb.on_hand),0)::integer into batch_total from public.inventory_lot_balances lb
    where lb.tenant_id=target_tenant and lb.store_id=target_store and lb.product_id=target_product;
  balance_after:=balance_before+quantity_delta;
  if balance_after<0 then raise exception 'Adjustment would make stock negative'; end if;
  if balance_after<batch_total then raise exception 'Adjustment would reduce stock below recorded lot quantities'; end if;

  update public.inventory_balances set on_hand=balance_after,updated_at=now()
    where tenant_id=target_tenant and store_id=target_store and product_id=target_product;
  insert into public.inventory_movements(tenant_id,store_id,product_id,movement_type,quantity_delta,reason,reference_type,reference_id,created_by)
    values(target_tenant,target_store,target_product,'adjustment',quantity_delta,trim(adjustment_reason),'product',target_product,current_uid);
  insert into public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,reason,before_data,after_data)
    values(target_tenant,current_uid,'inventory.stock_adjusted','product',target_product::text,trim(adjustment_reason),
      jsonb_build_object('on_hand',balance_before),jsonb_build_object('on_hand',balance_after,'product',product_label));
  return balance_after;
end;
$$;
revoke all on function public.adjust_inventory_stock(uuid,uuid,uuid,integer,text) from public;
grant execute on function public.adjust_inventory_stock(uuid,uuid,uuid,integer,text) to authenticated;

create or replace function public.adjust_inventory_lot(
  target_tenant uuid,
  target_store uuid,
  target_product uuid,
  target_lot uuid,
  quantity_delta integer,
  adjustment_reason text
)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  current_uid uuid := auth.uid();
  balance_before integer;
  balance_after integer;
  lot_before integer;
  lot_expiry date;
  product_label text;
begin
  if current_uid is null then raise exception 'Authentication required'; end if;
  if not public.can_operate_store(target_tenant,target_store,array['owner','admin','manager']::public.member_role[]) then
    raise exception 'Store manager role required';
  end if;
  if quantity_delta=0 then raise exception 'Adjustment quantity cannot be zero'; end if;
  if length(trim(coalesce(adjustment_reason,'')))<3 then raise exception 'A reason is required'; end if;
  select p.name into product_label from public.products p
    where p.id=target_product and p.tenant_id=target_tenant and p.is_active;
  if product_label is null then raise exception 'Active product not found'; end if;
  insert into public.inventory_balances(tenant_id,store_id,product_id,on_hand)
    values(target_tenant,target_store,target_product,0) on conflict do nothing;
  select b.on_hand into balance_before from public.inventory_balances b
    where b.tenant_id=target_tenant and b.store_id=target_store and b.product_id=target_product for update;
  select lb.on_hand,l.expiry_date into lot_before,lot_expiry from public.inventory_lot_balances lb
    join public.product_lots l on l.tenant_id=lb.tenant_id and l.product_id=lb.product_id and l.id=lb.lot_id
    where lb.tenant_id=target_tenant and lb.store_id=target_store and lb.product_id=target_product and lb.lot_id=target_lot for update of lb;
  if lot_before is null then raise exception 'Lot stock not found in this store'; end if;
  if lot_before+quantity_delta<0 then raise exception 'Adjustment would make lot stock negative'; end if;
  if quantity_delta>0 and lot_expiry<current_date then raise exception 'Expired lot stock cannot be increased'; end if;
  balance_after:=balance_before+quantity_delta;
  if balance_after<0 then raise exception 'Adjustment would make stock negative'; end if;
  update public.inventory_lot_balances set on_hand=on_hand+quantity_delta,updated_at=now()
    where tenant_id=target_tenant and store_id=target_store and product_id=target_product and lot_id=target_lot;
  update public.inventory_balances set on_hand=balance_after,updated_at=now()
    where tenant_id=target_tenant and store_id=target_store and product_id=target_product;
  insert into public.inventory_movements(tenant_id,store_id,product_id,lot_id,movement_type,quantity_delta,reason,reference_type,reference_id,created_by)
    values(target_tenant,target_store,target_product,target_lot,'adjustment',quantity_delta,trim(adjustment_reason),'lot',target_lot,current_uid);
  insert into public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,reason,before_data,after_data)
    values(target_tenant,current_uid,'inventory.lot_adjusted','product',target_product::text,trim(adjustment_reason),
      jsonb_build_object('on_hand',balance_before,'lot_on_hand',lot_before),jsonb_build_object('on_hand',balance_after,'lot_on_hand',lot_before+quantity_delta,'lot_id',target_lot,'product',product_label));
  return balance_after;
end;
$$;
revoke all on function public.adjust_inventory_lot(uuid,uuid,uuid,uuid,integer,text) from public;
grant execute on function public.adjust_inventory_lot(uuid,uuid,uuid,uuid,integer,text) to authenticated;
