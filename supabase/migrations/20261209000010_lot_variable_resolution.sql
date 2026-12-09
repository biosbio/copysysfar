create or replace function public.receive_product_lot(
  target_tenant uuid,
  target_store uuid,
  target_product uuid,
  lot_code text,
  expiry_date date,
  received_quantity integer,
  purchase_price_xof bigint
)
returns uuid language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  current_uid uuid := auth.uid();
  resolved_lot uuid;
  existing_expiry date;
  existing_cost bigint;
  product_label text;
  stock_before integer;
begin
  if current_uid is null then raise exception 'Authentication required'; end if;
  if not public.can_operate_store(target_tenant,target_store,array['owner','admin','manager']::public.member_role[]) then
    raise exception 'Store manager role required';
  end if;
  if length(trim(coalesce(lot_code,'')))<1 or length(trim(lot_code))>80 then raise exception 'Lot code is required'; end if;
  if expiry_date is null or expiry_date<current_date then raise exception 'Expiry date must be today or later'; end if;
  if received_quantity is null or received_quantity<=0 then raise exception 'Received quantity must be greater than zero'; end if;
  if purchase_price_xof is null or purchase_price_xof<0 then raise exception 'Purchase price must be zero or greater'; end if;
  select p.name into product_label from public.products p
    where p.id=target_product and p.tenant_id=target_tenant and p.is_active;
  if product_label is null then raise exception 'Active product not found'; end if;

  insert into public.inventory_balances(tenant_id,store_id,product_id,on_hand)
    values(target_tenant,target_store,target_product,0) on conflict do nothing;
  select b.on_hand into stock_before from public.inventory_balances b
    where b.tenant_id=target_tenant and b.store_id=target_store and b.product_id=target_product for update;

  select l.id,l.expiry_date,l.purchase_price_xof into resolved_lot,existing_expiry,existing_cost
    from public.product_lots l where l.tenant_id=target_tenant and l.product_id=target_product and l.lot_code=trim(lot_code) for update;
  if resolved_lot is null then
    insert into public.product_lots(tenant_id,product_id,lot_code,expiry_date,purchase_price_xof)
      values(target_tenant,target_product,trim(lot_code),expiry_date,purchase_price_xof) returning id into resolved_lot;
  elsif existing_expiry is distinct from expiry_date or existing_cost is distinct from purchase_price_xof then
    raise exception 'Existing lot code has different expiry or cost';
  end if;

  insert into public.inventory_lot_balances(tenant_id,store_id,product_id,lot_id,on_hand)
    values(target_tenant,target_store,target_product,resolved_lot,0) on conflict do nothing;
  update public.inventory_lot_balances set on_hand=on_hand+received_quantity,updated_at=now()
    where tenant_id=target_tenant and store_id=target_store and product_id=target_product and lot_id=resolved_lot;
  update public.inventory_balances set on_hand=on_hand+received_quantity,updated_at=now()
    where tenant_id=target_tenant and store_id=target_store and product_id=target_product;
  insert into public.inventory_movements(tenant_id,store_id,product_id,lot_id,movement_type,quantity_delta,reason,reference_type,reference_id,created_by)
    values(target_tenant,target_store,target_product,resolved_lot,'purchase',received_quantity,
      'Receção do lote '||trim(lot_code),'lot',resolved_lot,current_uid);
  insert into public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,reason,before_data,after_data)
    values(target_tenant,current_uid,'inventory.lot_received','product',target_product::text,'Receção do lote '||trim(lot_code),
      jsonb_build_object('on_hand',stock_before),jsonb_build_object('on_hand',stock_before+received_quantity,'lot_id',resolved_lot,'expiry_date',expiry_date));
  return resolved_lot;
end;
$$;

revoke all on function public.receive_product_lot(uuid,uuid,uuid,text,date,integer,bigint) from public;
grant execute on function public.receive_product_lot(uuid,uuid,uuid,text,date,integer,bigint) to authenticated;
