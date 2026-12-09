-- Track stock per batch and sell batches by first-expiring-first-out.
create table public.inventory_lot_balances (
  tenant_id uuid not null,
  store_id uuid not null,
  product_id uuid not null,
  lot_id uuid not null,
  on_hand integer not null default 0 check (on_hand >= 0),
  updated_at timestamptz not null default now(),
  primary key (tenant_id,store_id,product_id,lot_id),
  foreign key (tenant_id,store_id,product_id) references public.inventory_balances(tenant_id,store_id,product_id) on delete restrict,
  foreign key (tenant_id,product_id,lot_id) references public.product_lots(tenant_id,product_id,id) on delete restrict
);
create index inventory_lot_balances_expiry_idx on public.inventory_lot_balances(tenant_id,store_id,product_id,lot_id);
alter table public.inventory_lot_balances enable row level security;
create policy inventory_lot_balances_read on public.inventory_lot_balances for select to authenticated
  using (public.can_operate_store(tenant_id,store_id,array['owner','admin','manager','pharmacist','cashier']::public.member_role[]));
grant select on public.inventory_lot_balances to authenticated;

insert into public.inventory_lot_balances(tenant_id,store_id,product_id,lot_id,on_hand)
select tenant_id,store_id,product_id,lot_id,sum(quantity_delta)::integer
from public.inventory_movements
where lot_id is not null
group by tenant_id,store_id,product_id,lot_id
having sum(quantity_delta)>=0
on conflict (tenant_id,store_id,product_id,lot_id) do update
  set on_hand=excluded.on_hand,updated_at=now();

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
  batch_stock integer;
  total_batch_stock integer;
  remaining_quantity integer;
  allocated_quantity integer;
  product_label text;
  product_barcode text;
  product_price bigint;
  sale_snapshot jsonb := '[]'::jsonb;
  requested record;
  saved_line jsonb;
  batch record;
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
  if exists(select 1 from jsonb_to_recordset(cart_items) as i(product_id uuid,quantity integer) where i.product_id is null or i.quantity is null or i.quantity<=0) then
    raise exception 'Cart item has an invalid product or quantity';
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
    select i.product_id,sum(i.quantity)::integer as quantity from jsonb_to_recordset(cart_items) as i(product_id uuid,quantity integer)
    group by i.product_id order by i.product_id
  loop
    select p.name,p.barcode,p.sale_price_xof into product_label,product_barcode,product_price
      from public.products p where p.id=requested.product_id and p.tenant_id=target_tenant and p.is_active;
    if product_label is null then raise exception 'Product not found or inactive'; end if;
    select b.on_hand into available_stock from public.inventory_balances b
      where b.tenant_id=target_tenant and b.store_id=target_store and b.product_id=requested.product_id for update;
    if available_stock is null then available_stock:=0; end if;
    select coalesce(sum(lb.on_hand),0)::integer into total_batch_stock from public.inventory_lot_balances lb
      where lb.tenant_id=target_tenant and lb.store_id=target_store and lb.product_id=requested.product_id;
    select coalesce(sum(lb.on_hand),0)::integer into batch_stock from public.inventory_lot_balances lb
      join public.product_lots l on l.tenant_id=lb.tenant_id and l.product_id=lb.product_id and l.id=lb.lot_id
      where lb.tenant_id=target_tenant and lb.store_id=target_store and lb.product_id=requested.product_id
        and lb.on_hand>0 and l.expiry_date>=current_date;
    available_stock:=greatest(0,available_stock-total_batch_stock)+batch_stock;
    if available_stock<requested.quantity then raise exception 'Insufficient unexpired stock for product %',product_label; end if;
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
  elsif cash_received_xof is not null then raise exception 'Cash received must be empty for non-cash methods'; end if;

  insert into public.sales(tenant_id,store_id,local_operation_id,terminal_id,status,seller_id,subtotal_xof,discount_xof,total_xof,sold_at)
    values(target_tenant,target_store,operation_id,trim(terminal_id),'completed',current_uid,subtotal,0,subtotal,now()) returning id into sale_id;

  for saved_line in select value from jsonb_array_elements(sale_snapshot)
  loop
    remaining_quantity:=(saved_line->>'quantity')::integer;
    for batch in
      select lb.lot_id,lb.on_hand from public.inventory_lot_balances lb
      join public.product_lots l on l.tenant_id=lb.tenant_id and l.product_id=lb.product_id and l.id=lb.lot_id
      where lb.tenant_id=target_tenant and lb.store_id=target_store and lb.product_id=(saved_line->>'product_id')::uuid
        and lb.on_hand>0 and l.expiry_date>=current_date
      order by l.expiry_date,l.lot_code for update of lb
    loop
      exit when remaining_quantity=0;
      allocated_quantity:=least(remaining_quantity,batch.on_hand);
      update public.inventory_lot_balances set on_hand=on_hand-allocated_quantity,updated_at=now()
        where tenant_id=target_tenant and store_id=target_store and product_id=(saved_line->>'product_id')::uuid and lot_id=batch.lot_id;
      insert into public.sale_items(tenant_id,sale_id,product_id,lot_id,product_name_snapshot,barcode_snapshot,quantity,unit_price_xof,discount_xof,line_total_xof)
        values(target_tenant,sale_id,(saved_line->>'product_id')::uuid,batch.lot_id,saved_line->>'name',saved_line->>'barcode',allocated_quantity,
          (saved_line->>'unit_price_xof')::bigint,0,(saved_line->>'unit_price_xof')::bigint*allocated_quantity);
      insert into public.inventory_movements(tenant_id,store_id,product_id,lot_id,movement_type,quantity_delta,reason,reference_type,reference_id,created_by)
        values(target_tenant,target_store,(saved_line->>'product_id')::uuid,batch.lot_id,'sale',-allocated_quantity,
          'Venda '||sale_id::text,'sale',sale_id,current_uid);
      remaining_quantity:=remaining_quantity-allocated_quantity;
    end loop;
    if remaining_quantity>0 then
      insert into public.sale_items(tenant_id,sale_id,product_id,lot_id,product_name_snapshot,barcode_snapshot,quantity,unit_price_xof,discount_xof,line_total_xof)
        values(target_tenant,sale_id,(saved_line->>'product_id')::uuid,null,saved_line->>'name',saved_line->>'barcode',remaining_quantity,
          (saved_line->>'unit_price_xof')::bigint,0,(saved_line->>'unit_price_xof')::bigint*remaining_quantity);
      insert into public.inventory_movements(tenant_id,store_id,product_id,lot_id,movement_type,quantity_delta,reason,reference_type,reference_id,created_by)
        values(target_tenant,target_store,(saved_line->>'product_id')::uuid,null,'sale',-remaining_quantity,
          'Venda '||sale_id::text,'sale',sale_id,current_uid);
    end if;
    update public.inventory_balances set on_hand=on_hand-(saved_line->>'quantity')::integer,updated_at=now()
      where tenant_id=target_tenant and store_id=target_store and product_id=(saved_line->>'product_id')::uuid;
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
