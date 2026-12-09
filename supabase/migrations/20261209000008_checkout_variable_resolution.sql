create or replace function public.complete_sale(
  target_tenant uuid,
  target_store uuid,
  terminal_id text,
  operation_id uuid,
  cart_items jsonb,
  payment_method public.payment_method,
  cash_received_xof bigint default null,
  payment_confirmed boolean default false
)
returns uuid language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  current_uid uuid := auth.uid();
  existing_sale uuid;
  sale_id uuid;
  subtotal bigint := 0;
  line_total bigint;
  available_stock integer;
  product_label text;
  product_barcode text;
  product_price bigint;
  sale_snapshot jsonb := '[]'::jsonb;
  requested record;
  saved_line jsonb;
begin
  if current_uid is null then raise exception 'Authentication required'; end if;
  if not public.can_operate_store(target_tenant,target_store,array['owner','admin','manager','pharmacist','cashier']::public.member_role[]) then
    raise exception 'Store access required';
  end if;
  if length(trim(coalesce(terminal_id,'')))<3 or operation_id is null then raise exception 'Invalid terminal or operation id'; end if;
  if not payment_confirmed then raise exception 'Manual payment confirmation required'; end if;
  if cart_items is null or jsonb_typeof(cart_items)<>'array' or jsonb_array_length(cart_items)=0 or jsonb_array_length(cart_items)>100 then
    raise exception 'Cart must contain between 1 and 100 items';
  end if;

  select s.id into existing_sale from public.sales s
    where s.tenant_id=target_tenant and s.terminal_id=trim(terminal_id) and s.local_operation_id=operation_id;
  if existing_sale is not null then
    if not exists(select 1 from public.sales s where s.id=existing_sale and s.seller_id=current_uid) then
      raise exception 'Operation id already belongs to another seller';
    end if;
    return existing_sale;
  end if;

  for requested in
    select i.product_id,sum(i.quantity)::integer as quantity
    from jsonb_to_recordset(cart_items) as i(product_id uuid,quantity integer)
    group by i.product_id order by i.product_id
  loop
    if requested.product_id is null or requested.quantity is null or requested.quantity<=0 then
      raise exception 'Cart item has an invalid product or quantity';
    end if;
    select p.name,p.barcode,p.sale_price_xof into product_label,product_barcode,product_price
      from public.products p where p.id=requested.product_id and p.tenant_id=target_tenant and p.is_active;
    if product_label is null then raise exception 'Product not found or inactive'; end if;
    select b.on_hand into available_stock from public.inventory_balances b
      where b.tenant_id=target_tenant and b.store_id=target_store and b.product_id=requested.product_id for update;
    if available_stock is null then available_stock:=0; end if;
    if available_stock<requested.quantity then raise exception 'Insufficient stock for product %',product_label; end if;
    line_total:=product_price*requested.quantity;
    subtotal:=subtotal+line_total;
    sale_snapshot:=sale_snapshot||jsonb_build_array(jsonb_build_object(
      'product_id',requested.product_id,'name',product_label,'barcode',product_barcode,
      'quantity',requested.quantity,'unit_price_xof',product_price,'line_total_xof',line_total
    ));
  end loop;
  if subtotal<=0 then raise exception 'Sale total must be greater than zero'; end if;
  if payment_method='cash' then
    if cash_received_xof is null or cash_received_xof<subtotal then raise exception 'Cash received is below the sale total'; end if;
  elsif cash_received_xof is not null then
    raise exception 'Cash received must be empty for non-cash methods';
  end if;

  insert into public.sales(tenant_id,store_id,local_operation_id,terminal_id,status,seller_id,subtotal_xof,discount_xof,total_xof,sold_at)
    values(target_tenant,target_store,operation_id,trim(terminal_id),'completed',current_uid,subtotal,0,subtotal,now()) returning id into sale_id;

  for saved_line in select value from jsonb_array_elements(sale_snapshot)
  loop
    insert into public.sale_items(tenant_id,sale_id,product_id,product_name_snapshot,barcode_snapshot,quantity,unit_price_xof,discount_xof,line_total_xof)
      values(target_tenant,sale_id,(saved_line->>'product_id')::uuid,saved_line->>'name',saved_line->>'barcode',
        (saved_line->>'quantity')::integer,(saved_line->>'unit_price_xof')::bigint,0,(saved_line->>'line_total_xof')::bigint);
    update public.inventory_balances set on_hand=on_hand-(saved_line->>'quantity')::integer,updated_at=now()
      where tenant_id=target_tenant and store_id=target_store and product_id=(saved_line->>'product_id')::uuid;
    insert into public.inventory_movements(tenant_id,store_id,product_id,movement_type,quantity_delta,reason,reference_type,reference_id,created_by)
      values(target_tenant,target_store,(saved_line->>'product_id')::uuid,'sale',-(saved_line->>'quantity')::integer,
        'Venda '||sale_id::text,'sale',sale_id,current_uid);
  end loop;

  insert into public.sale_payments(tenant_id,sale_id,method,amount_xof,provider_label,cash_received_xof,change_xof,manually_confirmed_by,manually_confirmed_at)
    values(target_tenant,sale_id,payment_method,subtotal,payment_method::text,cash_received_xof,
      case when payment_method='cash' then cash_received_xof-subtotal else null end,current_uid,now());
  insert into public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,after_data)
    values(target_tenant,current_uid,'pos.sale_completed','sale',sale_id::text,
      jsonb_build_object('store_id',target_store,'total_xof',subtotal,'payment_method',payment_method));
  return sale_id;
end;
$$;

revoke all on function public.complete_sale(uuid,uuid,text,uuid,jsonb,public.payment_method,bigint,boolean) from public;
grant execute on function public.complete_sale(uuid,uuid,text,uuid,jsonb,public.payment_method,bigint,boolean) to authenticated;
