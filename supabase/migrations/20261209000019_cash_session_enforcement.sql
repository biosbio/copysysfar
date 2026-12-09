-- A cash payment must belong to an open till session. Attribute the sale by
-- its database commit time so delayed offline sync is counted in the session
-- that was open when it actually reached the server.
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
    if line.product_id is null or line.unit_price_xof is null or line.product_name_snapshot is null then raise exception 'Terminal price snapshot is missing'; end if;
    select p.name,p.sale_price_xof into current_name,current_price from public.products p
      where p.id=line.product_id and p.tenant_id=target_tenant and p.is_active for update;
    if not found then raise exception 'Product not found or inactive'; end if;
    if current_price<>line.unit_price_xof or current_name<>line.product_name_snapshot then raise exception 'Price or name changed since this terminal last synchronized'; end if;
  end loop;
  if payment_method='cash' then
    perform 1 from public.cash_sessions c where c.tenant_id=target_tenant and c.store_id=target_store and c.closed_at is null for update;
    if not found then raise exception 'An open cash session is required for cash payments'; end if;
  end if;
  select public.complete_sale(target_tenant,target_store,terminal_id,operation_id,cart_items,payment_method,cash_received_xof,payment_confirmed)
    into completed_sale;
  return completed_sale;
end;
$$;
revoke all on function public.complete_sale_checked(uuid,uuid,text,uuid,jsonb,public.payment_method,bigint,boolean) from public;
grant execute on function public.complete_sale_checked(uuid,uuid,text,uuid,jsonb,public.payment_method,bigint,boolean) to authenticated;

create or replace function public.close_cash_session(target_tenant uuid,target_session uuid,counted_amount bigint,close_notes text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  current_uid uuid:=auth.uid(); session_row public.cash_sessions%rowtype;
  expected_amount bigint; variance_amount bigint; close_time timestamptz:=now();
begin
  if current_uid is null then raise exception 'Authentication required'; end if;
  if counted_amount is null or counted_amount<0 then raise exception 'Counted amount must be zero or greater'; end if;
  select * into session_row from public.cash_sessions c where c.id=target_session and c.tenant_id=target_tenant for update;
  if not found then raise exception 'Cash session not found'; end if;
  if session_row.closed_at is not null then raise exception 'Cash session is already closed'; end if;
  if not public.can_operate_store(target_tenant,session_row.store_id,array['owner','admin','manager','cashier']::public.member_role[])
     or (session_row.opened_by<>current_uid and not public.can_operate_store(target_tenant,session_row.store_id,array['owner','admin','manager']::public.member_role[])) then
    raise exception 'Only the cashier who opened the session or a manager can close it';
  end if;
  select session_row.opening_balance_xof+coalesce(sum(p.amount_xof),0) into expected_amount
    from public.sale_payments p join public.sales s on s.tenant_id=p.tenant_id and s.id=p.sale_id
    where p.tenant_id=target_tenant and s.store_id=session_row.store_id and p.method='cash'
      and s.status='completed' and s.sold_at>=session_row.opened_at and s.sold_at<=close_time;
  variance_amount:=counted_amount-expected_amount;
  update public.cash_sessions set closed_by=current_uid,closed_at=close_time,counted_total_xof=counted_amount,
    notes=nullif(left(trim(coalesce(close_notes,'')),500),'') where id=target_session;
  insert into public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,reason,before_data,after_data)
    values(target_tenant,current_uid,'cash.session_closed','cash_session',target_session::text,
      nullif(left(trim(coalesce(close_notes,'')),500),''),jsonb_build_object('opening_balance_xof',session_row.opening_balance_xof),
      jsonb_build_object('expected_xof',expected_amount,'counted_xof',counted_amount,'variance_xof',variance_amount));
  return jsonb_build_object('session_id',target_session,'expected_xof',expected_amount,'counted_xof',counted_amount,'variance_xof',variance_amount);
end;
$$;
revoke all on function public.close_cash_session(uuid,uuid,bigint,text) from public;
grant execute on function public.close_cash_session(uuid,uuid,bigint,text) to authenticated;
