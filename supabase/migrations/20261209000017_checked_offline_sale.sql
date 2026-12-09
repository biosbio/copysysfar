-- Preserve the price shown by a terminal. The existing checkout remains the only writer of sales/stock;
-- this wrapper locks and checks the snapshot first, then calls it within the same database transaction.
create or replace function public.complete_sale_checked(
  target_tenant uuid,target_store uuid,terminal_id text,operation_id uuid,cart_items jsonb,
  payment_method public.payment_method,cash_received_xof bigint,payment_confirmed boolean
)
returns uuid language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare current_uid uuid:=auth.uid(); line record; current_name text; current_price bigint; completed_sale uuid; existing_sale uuid;
begin
  if current_uid is null then raise exception 'Authentication required'; end if;
  if not public.can_operate_store(target_tenant,target_store,array['owner','admin','manager','pharmacist','cashier']::public.member_role[]) then
    raise exception 'Store access required';
  end if;
  if length(trim(coalesce(terminal_id,'')))<3 or operation_id is null then raise exception 'Invalid terminal or operation id'; end if;
  if cart_items is null or jsonb_typeof(cart_items)<>'array' or jsonb_array_length(cart_items)=0 or jsonb_array_length(cart_items)>100 then
    raise exception 'Cart must contain between 1 and 100 items';
  end if;
  select s.id into existing_sale from public.sales s
    where s.tenant_id=target_tenant and s.terminal_id=trim(terminal_id) and s.local_operation_id=operation_id;
  if existing_sale is not null then
    if not exists(select 1 from public.sales s where s.id=existing_sale and s.seller_id=current_uid) then raise exception 'Operation id already belongs to another seller'; end if;
    return existing_sale;
  end if;
  for line in
    select x.product_id,x.unit_price_xof,x.product_name_snapshot
    from jsonb_to_recordset(cart_items) as x(product_id uuid,quantity integer,unit_price_xof bigint,product_name_snapshot text)
    group by x.product_id,x.unit_price_xof,x.product_name_snapshot order by x.product_id
  loop
    if line.product_id is null or line.unit_price_xof is null or line.product_name_snapshot is null then
      raise exception 'Terminal price snapshot is missing';
    end if;
    select p.name,p.sale_price_xof into current_name,current_price from public.products p
      where p.id=line.product_id and p.tenant_id=target_tenant and p.is_active for update;
    if not found then raise exception 'Product not found or inactive'; end if;
    if current_price<>line.unit_price_xof or current_name<>line.product_name_snapshot then
      raise exception 'Price or name changed since this terminal last synchronized';
    end if;
  end loop;
  select public.complete_sale(target_tenant,target_store,terminal_id,operation_id,cart_items,payment_method,cash_received_xof,payment_confirmed)
    into completed_sale;
  return completed_sale;
end;
$$;
revoke all on function public.complete_sale_checked(uuid,uuid,text,uuid,jsonb,public.payment_method,bigint,boolean) from public;
grant execute on function public.complete_sale_checked(uuid,uuid,text,uuid,jsonb,public.payment_method,bigint,boolean) to authenticated;
