-- Keep a locked per-store balance beside the append-only movement ledger.
create table public.inventory_balances (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  store_id uuid not null,
  product_id uuid not null,
  on_hand integer not null default 0 check (on_hand >= 0),
  updated_at timestamptz not null default now(),
  primary key (tenant_id,store_id,product_id),
  foreign key (tenant_id,store_id) references public.stores(tenant_id,id) on delete restrict,
  foreign key (tenant_id,product_id) references public.products(tenant_id,id) on delete restrict
);
create index inventory_balances_product_idx on public.inventory_balances(tenant_id,product_id,store_id);
alter table public.inventory_balances enable row level security;
create policy balances_read on public.inventory_balances for select to authenticated
  using (public.can_operate_store(tenant_id,store_id,array['owner','admin','manager','pharmacist','cashier']::public.member_role[]));
grant select on public.inventory_balances to authenticated;

insert into public.inventory_balances(tenant_id,store_id,product_id,on_hand)
select tenant_id,store_id,product_id,sum(quantity_delta)::integer
from public.inventory_movements
group by tenant_id,store_id,product_id
having sum(quantity_delta) >= 0
on conflict (tenant_id,store_id,product_id) do update
  set on_hand=excluded.on_hand,updated_at=now();

alter table public.sale_payments
  add column cash_received_xof bigint check (cash_received_xof is null or cash_received_xof >= 0),
  add column change_xof bigint check (change_xof is null or change_xof >= 0);

create or replace function public.create_product_with_stock(
  target_tenant uuid,
  target_store uuid,
  product_id uuid,
  product_name text,
  product_barcode text,
  unit_price_xof bigint,
  initial_quantity integer,
  image_path text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare current_uid uuid := auth.uid();
begin
  if current_uid is null then raise exception 'Authentication required'; end if;
  if not public.has_tenant_role(target_tenant,array['owner','admin','manager']::public.member_role[]) then
    raise exception 'Product manager role required';
  end if;
  if not public.can_operate_store(target_tenant,target_store,array['owner','admin','manager']::public.member_role[]) then
    raise exception 'You cannot add stock to this store';
  end if;
  if trim(product_name)='' or trim(product_barcode)='' then raise exception 'Name and barcode are required'; end if;
  if unit_price_xof<0 or initial_quantity<0 then raise exception 'Price and quantity must be zero or greater'; end if;
  if image_path is not null and split_part(image_path,'/',1)<>target_tenant::text then
    raise exception 'Product image must belong to this pharmacy';
  end if;

  insert into public.products(id,tenant_id,sku,barcode,name,sale_price_xof,image_path)
    values(product_id,target_tenant,trim(product_barcode),trim(product_barcode),trim(product_name),unit_price_xof,image_path);

  insert into public.inventory_balances(tenant_id,store_id,product_id,on_hand)
    values(target_tenant,target_store,product_id,initial_quantity);
  if initial_quantity>0 then
    insert into public.inventory_movements(tenant_id,store_id,product_id,movement_type,quantity_delta,reason,reference_type,reference_id,created_by)
      values(target_tenant,target_store,product_id,'opening',initial_quantity,'Stock inicial ao cadastrar produto','product',product_id,current_uid);
  end if;
  return product_id;
end;
$$;
revoke all on function public.create_product_with_stock(uuid,uuid,uuid,text,text,bigint,integer,text) from public;
grant execute on function public.create_product_with_stock(uuid,uuid,uuid,text,text,bigint,integer,text) to authenticated;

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
  balance_after := balance_before + quantity_delta;
  if balance_after<0 then raise exception 'Adjustment would make stock negative'; end if;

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
