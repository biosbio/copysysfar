


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE SCHEMA IF NOT EXISTS "public";


ALTER SCHEMA "public" OWNER TO "pg_database_owner";


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE TYPE "public"."member_role" AS ENUM (
    'owner',
    'admin',
    'manager',
    'pharmacist',
    'cashier',
    'viewer'
);


ALTER TYPE "public"."member_role" OWNER TO "postgres";


CREATE TYPE "public"."member_status" AS ENUM (
    'active',
    'invited',
    'suspended'
);


ALTER TYPE "public"."member_status" OWNER TO "postgres";


CREATE TYPE "public"."payment_method" AS ENUM (
    'cash',
    'card',
    'orange_money',
    'mobile_money'
);


ALTER TYPE "public"."payment_method" OWNER TO "postgres";


CREATE TYPE "public"."sale_status" AS ENUM (
    'completed',
    'voided',
    'pending_review'
);


ALTER TYPE "public"."sale_status" OWNER TO "postgres";


CREATE TYPE "public"."tenant_status" AS ENUM (
    'active',
    'suspended',
    'closed'
);


ALTER TYPE "public"."tenant_status" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."accept_pending_membership"() RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare current_uid uuid:=auth.uid(); accepted_tenant uuid;
begin
  if current_uid is null then raise exception 'Authentication required'; end if;
  if not exists(select 1 from auth.users u where u.id=current_uid and u.email_confirmed_at is not null) then
    raise exception 'Confirm your email before accepting an invitation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(current_uid::text,0));
  if exists(select 1 from public.tenant_members m where m.user_id=current_uid and m.status='active') then
    return (select m.tenant_id from public.tenant_members m where m.user_id=current_uid and m.status='active' limit 1);
  end if;
  select m.tenant_id into accepted_tenant from public.tenant_members m
    where m.user_id=current_uid and m.status='invited' order by m.created_at limit 1 for update;
  if accepted_tenant is null then return null; end if;
  update public.tenant_members set status='active',updated_at=now()
    where tenant_id=accepted_tenant and user_id=current_uid and status='invited';
  insert into public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,after_data)
    values(accepted_tenant,current_uid,'team.invitation_accepted','tenant_member',current_uid::text,jsonb_build_object('status','active'));
  return accepted_tenant;
end;
$$;


ALTER FUNCTION "public"."accept_pending_membership"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."adjust_inventory_lot"("target_tenant" "uuid", "target_store" "uuid", "target_product" "uuid", "target_lot" "uuid", "quantity_delta" integer, "adjustment_reason" "text") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."adjust_inventory_lot"("target_tenant" "uuid", "target_store" "uuid", "target_product" "uuid", "target_lot" "uuid", "quantity_delta" integer, "adjustment_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."adjust_inventory_stock"("target_tenant" "uuid", "target_store" "uuid", "target_product" "uuid", "quantity_delta" integer, "adjustment_reason" "text") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."adjust_inventory_stock"("target_tenant" "uuid", "target_store" "uuid", "target_product" "uuid", "quantity_delta" integer, "adjustment_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."audit_product_catalog_change"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare actor uuid:=auth.uid(); action_name text; before_row jsonb;
begin
  if actor is null then return new; end if;
  if tg_op='INSERT' then
    action_name:='catalog.product_created';
    before_row:=null;
  else
    if old.name is not distinct from new.name and old.sku is not distinct from new.sku
       and old.barcode is not distinct from new.barcode and old.sale_price_xof is not distinct from new.sale_price_xof
       and old.is_active is not distinct from new.is_active and old.image_path is not distinct from new.image_path then return new; end if;
    action_name:='catalog.product_updated';
    before_row:=jsonb_build_object('name',old.name,'sku',old.sku,'barcode',old.barcode,'sale_price_xof',old.sale_price_xof,'is_active',old.is_active,'image_path',old.image_path);
  end if;
  insert into public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,before_data,after_data)
    values(new.tenant_id,actor,action_name,'product',new.id::text,before_row,
      jsonb_build_object('name',new.name,'sku',new.sku,'barcode',new.barcode,'sale_price_xof',new.sale_price_xof,'is_active',new.is_active,'image_path',new.image_path));
  return new;
end;
$$;


ALTER FUNCTION "public"."audit_product_catalog_change"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."audit_store_change"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare actor uuid:=auth.uid(); action_name text; before_row jsonb;
begin
  if actor is null then return new; end if;
  if tg_op='INSERT' then
    action_name:='tenant.store_created';
    before_row:=null;
  else
    if old.code is not distinct from new.code and old.name is not distinct from new.name and old.tax_id is not distinct from new.tax_id
       and old.address is not distinct from new.address and old.phone is not distinct from new.phone and old.is_active is not distinct from new.is_active then return new; end if;
    action_name:='tenant.store_updated';
    before_row:=jsonb_build_object('code',old.code,'name',old.name,'tax_id',old.tax_id,'address',old.address,'phone',old.phone,'is_active',old.is_active);
  end if;
  insert into public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,before_data,after_data)
    values(new.tenant_id,actor,action_name,'store',new.id::text,before_row,
      jsonb_build_object('code',new.code,'name',new.name,'tax_id',new.tax_id,'address',new.address,'phone',new.phone,'is_active',new.is_active));
  return new;
end;
$$;


ALTER FUNCTION "public"."audit_store_change"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."audit_tenant_member_change"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare actor uuid:=auth.uid(); action_name text; before_row jsonb; after_row jsonb;
begin
  if actor is null then return new; end if;
  if tg_op='INSERT' then
    action_name:='team.member_added';
    before_row:=null;
  else
    if old.role is not distinct from new.role and old.status is not distinct from new.status and old.store_id is not distinct from new.store_id then return new; end if;
    action_name:='team.member_access_changed';
    before_row:=jsonb_build_object('role',old.role,'status',old.status,'store_id',old.store_id);
  end if;
  after_row:=jsonb_build_object('role',new.role,'status',new.status,'store_id',new.store_id);
  insert into public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,before_data,after_data)
    values(new.tenant_id,actor,action_name,'tenant_member',new.user_id::text,before_row,after_row);
  return new;
end;
$$;


ALTER FUNCTION "public"."audit_tenant_member_change"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."bootstrap_tenant"("tenant_slug" "text", "pharmacy_name" "text", "owner_name" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  new_id uuid;
  new_store_id uuid;
  current_uid uuid := auth.uid();
begin
  if current_uid is null then raise exception 'Authentication required'; end if;
  if exists(select 1 from public.tenant_members where user_id=current_uid and status='active') then
    raise exception 'User already belongs to a tenant';
  end if;
  insert into public.tenants(slug,legal_name,display_name)
    values(lower(trim(tenant_slug)),trim(pharmacy_name),trim(pharmacy_name)) returning id into new_id;
  insert into public.tenant_branding(tenant_id) values(new_id);
  insert into public.stores(tenant_id,code,name)
    values(new_id,'principal',trim(pharmacy_name)) returning id into new_store_id;
  insert into public.tenant_members(tenant_id,user_id,role,status,store_id,display_name)
    values(new_id,current_uid,'owner','active',new_store_id,trim(owner_name));
  return new_id;
end;
$$;


ALTER FUNCTION "public"."bootstrap_tenant"("tenant_slug" "text", "pharmacy_name" "text", "owner_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."brand_contrast_on_white"("color_hex" "text") RETURNS numeric
    LANGUAGE "plpgsql" IMMUTABLE STRICT
    SET "search_path" TO ''
    AS $_$
declare r numeric; g numeric; b numeric; luminance numeric;
begin
  if color_hex !~ '^#[0-9A-Fa-f]{6}$' then return 0; end if;
  r:=get_byte(decode(substr(color_hex,2,2),'hex'),0)::numeric/255;
  g:=get_byte(decode(substr(color_hex,4,2),'hex'),0)::numeric/255;
  b:=get_byte(decode(substr(color_hex,6,2),'hex'),0)::numeric/255;
  if r<=0.04045 then r:=r/12.92; else r:=power((r+0.055)/1.055,2.4); end if;
  if g<=0.04045 then g:=g/12.92; else g:=power((g+0.055)/1.055,2.4); end if;
  if b<=0.04045 then b:=b/12.92; else b:=power((b+0.055)/1.055,2.4); end if;
  luminance:=r*0.2126+g*0.7152+b*0.0722;
  return 1.05/(luminance+0.05);
end;
$_$;


ALTER FUNCTION "public"."brand_contrast_on_white"("color_hex" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."can_operate_store"("target_tenant" "uuid", "target_store" "uuid", "allowed" "public"."member_role"[]) RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists(
    select 1 from public.stores s
    where s.id=target_store and s.tenant_id=target_tenant and s.is_active
      and public.has_store_role(s.tenant_id,s.id,allowed)
  );
$$;


ALTER FUNCTION "public"."can_operate_store"("target_tenant" "uuid", "target_store" "uuid", "allowed" "public"."member_role"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."close_cash_session"("target_tenant" "uuid", "target_session" "uuid", "counted_amount" bigint, "close_notes" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."close_cash_session"("target_tenant" "uuid", "target_session" "uuid", "counted_amount" bigint, "close_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."complete_sale"("target_tenant" "uuid", "target_store" "uuid", "terminal_id" "text", "operation_id" "uuid", "cart_items" "jsonb", "payment_method" "public"."payment_method", "cash_received_xof" bigint DEFAULT NULL::bigint, "payment_confirmed" boolean DEFAULT false) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."complete_sale"("target_tenant" "uuid", "target_store" "uuid", "terminal_id" "text", "operation_id" "uuid", "cart_items" "jsonb", "payment_method" "public"."payment_method", "cash_received_xof" bigint, "payment_confirmed" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."complete_sale_checked"("target_tenant" "uuid", "target_store" "uuid", "terminal_id" "text", "operation_id" "uuid", "cart_items" "jsonb", "payment_method" "public"."payment_method", "cash_received_xof" bigint, "payment_confirmed" boolean) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."complete_sale_checked"("target_tenant" "uuid", "target_store" "uuid", "terminal_id" "text", "operation_id" "uuid", "cart_items" "jsonb", "payment_method" "public"."payment_method", "cash_received_xof" bigint, "payment_confirmed" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_product_with_stock"("target_tenant" "uuid", "target_store" "uuid", "product_id" "uuid", "product_name" "text", "product_barcode" "text", "unit_price_xof" bigint, "initial_quantity" integer, "image_path" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."create_product_with_stock"("target_tenant" "uuid", "target_store" "uuid", "product_id" "uuid", "product_name" "text", "product_barcode" "text", "unit_price_xof" bigint, "initial_quantity" integer, "image_path" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_dashboard_summary"("target_tenant" "uuid", "target_store" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if not public.can_operate_store(target_tenant,target_store,array['owner','admin','manager','pharmacist','cashier','viewer']::public.member_role[]) then
    raise exception 'Store access required';
  end if;
  return jsonb_build_object(
    'sales_count',coalesce((select count(*) from public.sales s where s.tenant_id=target_tenant and s.store_id=target_store and s.status='completed'),0),
    'gross_total_xof',coalesce((select sum(s.total_xof) from public.sales s where s.tenant_id=target_tenant and s.store_id=target_store and s.status='completed'),0),
    'product_count',coalesce((select count(*) from public.products p where p.tenant_id=target_tenant and p.is_active),0),
    'low_stock_count',coalesce((select count(*) from public.inventory_balances b join public.products p on p.tenant_id=b.tenant_id and p.id=b.product_id where b.tenant_id=target_tenant and b.store_id=target_store and p.is_active and b.on_hand<=5),0)
  );
end;
$$;


ALTER FUNCTION "public"."get_dashboard_summary"("target_tenant" "uuid", "target_store" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_store_report"("target_tenant" "uuid", "target_store" "uuid", "period_start" "date", "period_end" "date") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare result jsonb; start_at timestamptz; end_at timestamptz;
begin
  if not public.can_operate_store(target_tenant,target_store,array['owner','admin','manager']::public.member_role[]) then
    raise exception 'Store manager role required';
  end if;
  if period_start is null or period_end is null or period_end<period_start or period_end-period_start>366 then
    raise exception 'Report period must be between 1 and 367 days';
  end if;
  start_at:=period_start::timestamp at time zone 'UTC'; end_at:=(period_end+1)::timestamp at time zone 'UTC';
  select jsonb_build_object(
    'period_start',period_start,'period_end',period_end,
    'sales_count',coalesce((select count(*) from public.sales s where s.tenant_id=target_tenant and s.store_id=target_store and s.status='completed' and s.sold_at>=start_at and s.sold_at<end_at),0),
    'gross_total_xof',coalesce((select sum(s.total_xof) from public.sales s where s.tenant_id=target_tenant and s.store_id=target_store and s.status='completed' and s.sold_at>=start_at and s.sold_at<end_at),0),
    'average_sale_xof',coalesce((select round(avg(s.total_xof)) from public.sales s where s.tenant_id=target_tenant and s.store_id=target_store and s.status='completed' and s.sold_at>=start_at and s.sold_at<end_at),0),
    'gross_margin_xof',coalesce((select sum(i.line_total_xof-l.purchase_price_xof*i.quantity) from public.sale_items i join public.sales s on s.tenant_id=i.tenant_id and s.id=i.sale_id join public.product_lots l on l.tenant_id=i.tenant_id and l.product_id=i.product_id and l.id=i.lot_id where i.tenant_id=target_tenant and s.store_id=target_store and s.status='completed' and s.sold_at>=start_at and s.sold_at<end_at),0),
    'uncosted_units',coalesce((select sum(i.quantity) from public.sale_items i join public.sales s on s.tenant_id=i.tenant_id and s.id=i.sale_id where i.tenant_id=target_tenant and s.store_id=target_store and s.status='completed' and s.sold_at>=start_at and s.sold_at<end_at and i.lot_id is null),0),
    'payments',coalesce((select jsonb_agg(jsonb_build_object('method',x.method,'count',x.sale_count,'total_xof',x.total_xof) order by x.total_xof desc) from (select p.method,count(*) as sale_count,sum(p.amount_xof) as total_xof from public.sale_payments p join public.sales s on s.tenant_id=p.tenant_id and s.id=p.sale_id where p.tenant_id=target_tenant and s.store_id=target_store and s.status='completed' and s.sold_at>=start_at and s.sold_at<end_at group by p.method) x),'[]'::jsonb),
    'top_products',coalesce((select jsonb_agg(jsonb_build_object('name',x.product_name_snapshot,'quantity',x.units,'total_xof',x.total_xof) order by x.units desc,x.total_xof desc) from (select i.product_name_snapshot,sum(i.quantity)::bigint as units,sum(i.line_total_xof)::bigint as total_xof from public.sale_items i join public.sales s on s.tenant_id=i.tenant_id and s.id=i.sale_id where i.tenant_id=target_tenant and s.store_id=target_store and s.status='completed' and s.sold_at>=start_at and s.sold_at<end_at group by i.product_name_snapshot order by units desc,total_xof desc limit 10) x),'[]'::jsonb),
    'low_stock',coalesce((select jsonb_agg(jsonb_build_object('product_id',x.product_id,'name',x.name,'barcode',x.barcode,'on_hand',x.on_hand) order by x.on_hand,x.name) from (select p.id as product_id,p.name,p.barcode,b.on_hand from public.inventory_balances b join public.products p on p.tenant_id=b.tenant_id and p.id=b.product_id where b.tenant_id=target_tenant and b.store_id=target_store and p.is_active and b.on_hand<=5 order by b.on_hand,p.name limit 20) x),'[]'::jsonb),
    'expiring_lots',coalesce((select jsonb_agg(jsonb_build_object('product',x.name,'lot_code',x.lot_code,'expiry_date',x.expiry_date,'on_hand',x.on_hand) order by x.expiry_date,x.name) from (select p.name,l.lot_code,l.expiry_date,lb.on_hand from public.inventory_lot_balances lb join public.product_lots l on l.tenant_id=lb.tenant_id and l.product_id=lb.product_id and l.id=lb.lot_id join public.products p on p.tenant_id=lb.tenant_id and p.id=lb.product_id where lb.tenant_id=target_tenant and lb.store_id=target_store and lb.on_hand>0 and l.expiry_date<=current_date+30 order by l.expiry_date,p.name limit 50) x),'[]'::jsonb)
  ) into result;
  return result;
end;
$$;


ALTER FUNCTION "public"."get_store_report"("target_tenant" "uuid", "target_store" "uuid", "period_start" "date", "period_end" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."has_admin_assurance"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce((auth.jwt()->>'aal')='aal2',false);
$$;


ALTER FUNCTION "public"."has_admin_assurance"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."has_purchase_order_store_role"("target_tenant" "uuid", "target_order" "uuid", "allowed" "public"."member_role"[]) RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists(
    select 1 from public.purchase_orders p
    where p.id=target_order and p.tenant_id=target_tenant
      and public.can_operate_store(p.tenant_id,p.store_id,allowed)
  );
$$;


ALTER FUNCTION "public"."has_purchase_order_store_role"("target_tenant" "uuid", "target_order" "uuid", "allowed" "public"."member_role"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."has_sale_store_role"("target_tenant" "uuid", "target_sale" "uuid", "allowed" "public"."member_role"[]) RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists(
    select 1 from public.sales s
    where s.id=target_sale and s.tenant_id=target_tenant
      and public.can_operate_store(s.tenant_id,s.store_id,allowed)
  );
$$;


ALTER FUNCTION "public"."has_sale_store_role"("target_tenant" "uuid", "target_sale" "uuid", "allowed" "public"."member_role"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."has_store_role"("target_tenant" "uuid", "target_store" "uuid", "allowed" "public"."member_role"[]) RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select public.is_platform_admin() or exists(
    select 1 from public.tenant_members m
    where m.tenant_id=target_tenant and m.user_id=(select auth.uid()) and m.status='active'
      and m.role=any(allowed)
      and (m.role not in ('owner','admin') or public.has_admin_assurance())
      and (m.role='owner' or m.store_id is null or m.store_id=target_store)
  );
$$;


ALTER FUNCTION "public"."has_store_role"("target_tenant" "uuid", "target_store" "uuid", "allowed" "public"."member_role"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."has_tenant_role"("target_tenant" "uuid", "allowed" "public"."member_role"[]) RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists(
    select 1 from public.tenant_members m
    where m.tenant_id=target_tenant and m.user_id=(select auth.uid()) and m.status='active'
      and m.role=any(allowed)
      and (m.role not in ('owner','admin') or public.has_admin_assurance())
  );
$$;


ALTER FUNCTION "public"."has_tenant_role"("target_tenant" "uuid", "allowed" "public"."member_role"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_platform_admin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select public.has_admin_assurance() and exists(
    select 1 from public.platform_admins p where p.user_id=(select auth.uid())
  );
$$;


ALTER FUNCTION "public"."is_platform_admin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_tenant_member"("target_tenant" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists(select 1 from public.tenant_members m where m.tenant_id=target_tenant
    and m.user_id=(select auth.uid()) and m.status='active');
$$;


ALTER FUNCTION "public"."is_tenant_member"("target_tenant" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."link_tenant_member"("target_tenant" "uuid", "target_store" "uuid", "member_email" "text", "member_role" "public"."member_role") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  actor_id uuid := auth.uid();
  target_user uuid;
  existing_role public.member_role;
begin
  if actor_id is null then raise exception 'Authentication required'; end if;
  if not public.is_platform_admin()
     and not public.has_tenant_role(target_tenant,array['owner']::public.member_role[])
     and not public.has_store_role(target_tenant,target_store,array['admin']::public.member_role[]) then
    raise exception 'Administrator for this store required';
  end if;
  if member_role not in ('admin','manager','pharmacist','cashier','viewer') then
    raise exception 'This role cannot be assigned';
  end if;
  if not exists(select 1 from public.stores s where s.id=target_store and s.tenant_id=target_tenant and s.is_active) then
    raise exception 'Active store does not belong to this pharmacy';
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


ALTER FUNCTION "public"."link_tenant_member"("target_tenant" "uuid", "target_store" "uuid", "member_email" "text", "member_role" "public"."member_role") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."list_tenant_members"("target_tenant" "uuid") RETURNS TABLE("user_id" "uuid", "email" "text", "display_name" "text", "role" "public"."member_role", "store_id" "uuid", "status" "public"."member_status")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if not public.is_platform_admin()
     and not public.has_tenant_role(target_tenant,array['owner']::public.member_role[])
     and not public.has_tenant_role(target_tenant,array['admin']::public.member_role[]) then
    raise exception 'Store administrator required';
  end if;
  return query
    select m.user_id,u.email::text,m.display_name,m.role,m.store_id,m.status
    from public.tenant_members m join auth.users u on u.id=m.user_id
    where m.tenant_id=target_tenant
      and (public.is_platform_admin()
        or public.has_tenant_role(target_tenant,array['owner']::public.member_role[])
        or public.has_store_role(target_tenant,m.store_id,array['admin']::public.member_role[]))
    order by m.created_at;
end;
$$;


ALTER FUNCTION "public"."list_tenant_members"("target_tenant" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."open_cash_session"("target_tenant" "uuid", "target_store" "uuid", "opening_amount" bigint DEFAULT 0) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare current_uid uuid:=auth.uid(); new_session uuid;
begin
  if current_uid is null then raise exception 'Authentication required'; end if;
  if opening_amount is null or opening_amount<0 then raise exception 'Opening amount must be zero or greater'; end if;
  if not public.can_operate_store(target_tenant,target_store,array['owner','admin','manager','cashier']::public.member_role[]) then
    raise exception 'Cashier role required for this store';
  end if;
  insert into public.cash_sessions(tenant_id,store_id,opened_by,opening_balance_xof)
    values(target_tenant,target_store,current_uid,opening_amount) returning id into new_session;
  insert into public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,after_data)
    values(target_tenant,current_uid,'cash.session_opened','cash_session',new_session::text,
      jsonb_build_object('store_id',target_store,'opening_balance_xof',opening_amount));
  return new_session;
end;
$$;


ALTER FUNCTION "public"."open_cash_session"("target_tenant" "uuid", "target_store" "uuid", "opening_amount" bigint) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."platform_create_tenant"("tenant_slug" "text", "pharmacy_name" "text", "owner_email" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."platform_create_tenant"("tenant_slug" "text", "pharmacy_name" "text", "owner_email" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."receive_product_lot"("target_tenant" "uuid", "target_store" "uuid", "target_product" "uuid", "lot_code" "text", "expiry_date" "date", "received_quantity" integer, "purchase_price_xof" bigint) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."receive_product_lot"("target_tenant" "uuid", "target_store" "uuid", "target_product" "uuid", "lot_code" "text", "expiry_date" "date", "received_quantity" integer, "purchase_price_xof" bigint) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."receive_purchase_order"("target_tenant" "uuid", "target_store" "uuid", "target_supplier" "uuid", "order_items" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
#variable_conflict use_variable
declare
  current_uid uuid:=auth.uid(); order_id uuid; line record; resolved_lot uuid;
begin
  if current_uid is null then raise exception 'Authentication required'; end if;
  if not public.can_operate_store(target_tenant,target_store,array['owner','admin','manager']::public.member_role[]) then
    raise exception 'Store manager role required';
  end if;
  if not exists(select 1 from public.suppliers s where s.id=target_supplier and s.tenant_id=target_tenant and s.is_active) then
    raise exception 'Active supplier not found';
  end if;
  if order_items is null or jsonb_typeof(order_items)<>'array' or jsonb_array_length(order_items)=0 or jsonb_array_length(order_items)>100 then
    raise exception 'Purchase must contain between 1 and 100 items';
  end if;
  insert into public.purchase_orders(tenant_id,store_id,supplier_id,status,ordered_at,received_at,created_by)
    values(target_tenant,target_store,target_supplier,'received',now(),now(),current_uid) returning id into order_id;
  for line in select * from jsonb_to_recordset(order_items) as x(product_id uuid,lot_code text,expiry_date date,quantity integer,unit_cost_xof bigint)
  loop
    if line.product_id is null or line.quantity is null or line.quantity<=0 or line.unit_cost_xof is null or line.unit_cost_xof<0 then
      raise exception 'Invalid product, quantity or unit cost';
    end if;
    select public.receive_product_lot(target_tenant,target_store,line.product_id,line.lot_code,line.expiry_date,line.quantity,line.unit_cost_xof)
      into resolved_lot;
    insert into public.purchase_order_items(tenant_id,order_id,product_id,lot_id,quantity_ordered,quantity_received,unit_cost_xof)
      values(target_tenant,order_id,line.product_id,resolved_lot,line.quantity,line.quantity,line.unit_cost_xof);
  end loop;
  insert into public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,after_data)
    values(target_tenant,current_uid,'purchase.received','purchase_order',order_id::text,
      jsonb_build_object('store_id',target_store,'supplier_id',target_supplier,'item_count',jsonb_array_length(order_items)));
  return order_id;
end;
$$;


ALTER FUNCTION "public"."receive_purchase_order"("target_tenant" "uuid", "target_store" "uuid", "target_supplier" "uuid", "order_items" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_tenant_export"("target_tenant" "uuid", "table_counts" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare current_uid uuid:=auth.uid();
begin
  if current_uid is null then raise exception 'Authentication required'; end if;
  if not (public.is_platform_admin() or public.has_tenant_role(target_tenant,array['owner']::public.member_role[])) then
    raise exception 'Platform administrator or tenant owner required';
  end if;
  if table_counts is null or jsonb_typeof(table_counts)<>'object' then raise exception 'Export summary is required'; end if;
  insert into public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,after_data)
    values(target_tenant,current_uid,'tenant.data_exported','tenant',target_tenant::text,
      jsonb_build_object('table_counts',table_counts,'exported_at',now()));
end;
$$;


ALTER FUNCTION "public"."record_tenant_export"("target_tenant" "uuid", "table_counts" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_tenant_member_access"("target_tenant" "uuid", "target_store" "uuid", "target_user" "uuid", "new_role" "public"."member_role", "change_reason" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
#variable_conflict use_variable
declare current_uid uuid:=auth.uid(); before_row jsonb; member_email text; old_store uuid;
begin
  if current_uid is null then raise exception 'Authentication required'; end if;
  if current_uid=target_user then raise exception 'You cannot change your own membership access'; end if;
  if new_role not in ('admin','manager','pharmacist','cashier','viewer') then raise exception 'This role cannot be assigned'; end if;
  if target_store is not null and not exists(select 1 from public.stores s where s.id=target_store and s.tenant_id=target_tenant and s.is_active) then
    raise exception 'Active store does not belong to this pharmacy';
  end if;
  if length(trim(coalesce(change_reason,'')))<3 or length(trim(change_reason))>500 then raise exception 'A reason between 3 and 500 characters is required'; end if;
  if exists(select 1 from public.tenant_members m where m.user_id=target_user and m.tenant_id<>target_tenant and m.status='active') then
    raise exception 'This account already belongs to another pharmacy';
  end if;
  select jsonb_build_object('role',m.role,'status',m.status,'store_id',m.store_id),u.email::text,m.store_id
    into before_row,member_email,old_store from public.tenant_members m join auth.users u on u.id=m.user_id
    where m.tenant_id=target_tenant and m.user_id=target_user for update of m;
  if before_row is null then raise exception 'Member not found'; end if;
  if before_row->>'role'='owner' then raise exception 'The owner access cannot be changed here'; end if;
  if not (public.is_platform_admin() or public.has_tenant_role(target_tenant,array['owner']::public.member_role[])
      or (old_store is not null and old_store=target_store and public.has_store_role(target_tenant,old_store,array['admin']::public.member_role[]))) then
    raise exception 'Administrator for this member store required';
  end if;
  update public.tenant_members set role=new_role,store_id=target_store,status='active',updated_at=now()
    where tenant_id=target_tenant and user_id=target_user;
  insert into public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,reason,before_data,after_data)
    values(target_tenant,current_uid,'team.member_access_changed','tenant_member',target_user::text,trim(change_reason),before_row,
      jsonb_build_object('role',new_role,'status','active','store_id',target_store,'email',member_email));
end;
$$;


ALTER FUNCTION "public"."set_tenant_member_access"("target_tenant" "uuid", "target_store" "uuid", "target_user" "uuid", "new_role" "public"."member_role", "change_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_tenant_member_status"("target_tenant" "uuid", "target_user" "uuid", "new_status" "public"."member_status", "change_reason" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare current_uid uuid:=auth.uid(); old_status public.member_status; old_role public.member_role; member_store uuid;
begin
  if current_uid is null then raise exception 'Authentication required'; end if;
  if new_status not in ('active','suspended') then raise exception 'Only active/suspended status can be set here'; end if;
  if current_uid=target_user then raise exception 'You cannot change your own membership status'; end if;
  if length(trim(coalesce(change_reason,'')))<3 or length(trim(change_reason))>500 then raise exception 'A reason between 3 and 500 characters is required'; end if;
  select m.status,m.role,m.store_id into old_status,old_role,member_store from public.tenant_members m
    where m.tenant_id=target_tenant and m.user_id=target_user for update;
  if old_status is null then raise exception 'Member not found'; end if;
  if old_role='owner' then raise exception 'The owner membership cannot be changed here'; end if;
  if not (public.is_platform_admin() or public.has_tenant_role(target_tenant,array['owner']::public.member_role[])
      or (member_store is not null and public.has_store_role(target_tenant,member_store,array['admin']::public.member_role[]))) then
    raise exception 'Administrator for this member store required';
  end if;
  update public.tenant_members set status=new_status,updated_at=now() where tenant_id=target_tenant and user_id=target_user;
  insert into public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,reason,before_data,after_data)
    values(target_tenant,current_uid,'team.member_status_changed','tenant_member',target_user::text,trim(change_reason),
      jsonb_build_object('status',old_status),jsonb_build_object('status',new_status));
end;
$$;


ALTER FUNCTION "public"."set_tenant_member_status"("target_tenant" "uuid", "target_user" "uuid", "new_status" "public"."member_status", "change_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."storage_path_tenant_id"("object_name" "text") RETURNS "uuid"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $_$
  select case
    when split_part(object_name,'/',1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then split_part(object_name,'/',1)::uuid
    else null
  end;
$_$;


ALTER FUNCTION "public"."storage_path_tenant_id"("object_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_tenant_branding"("target_tenant" "uuid", "new_display_name" "text", "new_primary_color" "text", "new_secondary_color" "text", "new_receipt_footer" "text", "new_logo_path" "text", "new_pharmacy_photo_path" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare current_uid uuid:=auth.uid(); before_branding jsonb;
begin
  if current_uid is null then raise exception 'Authentication required'; end if;
  if not (public.is_platform_admin() or public.has_tenant_role(target_tenant,array['owner']::public.member_role[])) then raise exception 'Platform administrator or tenant owner required'; end if;
  if length(trim(coalesce(new_display_name,'')))<2 or length(trim(new_display_name))>120 then raise exception 'Display name must contain 2 to 120 characters'; end if;
  if new_primary_color is null or new_secondary_color is null or new_primary_color !~ '^#[0-9A-Fa-f]{6}$' or new_secondary_color !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'Invalid brand color'; end if;
  if public.brand_contrast_on_white(new_primary_color)<4.5 then raise exception 'Primary color must meet 4.5:1 contrast on white'; end if;
  if new_receipt_footer is not null and length(new_receipt_footer)>300 then raise exception 'Receipt footer is too long'; end if;
  if new_logo_path is not null and (split_part(new_logo_path,'/',1)<>target_tenant::text or split_part(new_logo_path,'/',2)<>'branding') then raise exception 'Logo file must belong to this pharmacy'; end if;
  if new_pharmacy_photo_path is not null and (split_part(new_pharmacy_photo_path,'/',1)<>target_tenant::text or split_part(new_pharmacy_photo_path,'/',2)<>'branding') then raise exception 'Pharmacy photo must belong to this pharmacy'; end if;
  select jsonb_build_object('display_name',t.display_name,'primary_color',b.primary_color,'secondary_color',b.secondary_color,'logo_path',b.logo_path,'pharmacy_photo_path',b.pharmacy_photo_path,'receipt_footer',b.receipt_footer)
    into before_branding from public.tenants t left join public.tenant_branding b on b.tenant_id=t.id where t.id=target_tenant for update of t;
  if before_branding is null then raise exception 'Tenant not found'; end if;
  update public.tenants set display_name=trim(new_display_name),updated_at=now() where id=target_tenant;
  insert into public.tenant_branding(tenant_id,logo_path,pharmacy_photo_path,primary_color,secondary_color,receipt_footer,updated_by,updated_at)
    values(target_tenant,new_logo_path,new_pharmacy_photo_path,new_primary_color,new_secondary_color,nullif(trim(coalesce(new_receipt_footer,'')),''),current_uid,now())
    on conflict(tenant_id) do update set logo_path=excluded.logo_path,pharmacy_photo_path=excluded.pharmacy_photo_path,primary_color=excluded.primary_color,secondary_color=excluded.secondary_color,receipt_footer=excluded.receipt_footer,updated_by=excluded.updated_by,updated_at=now();
  insert into public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,before_data,after_data)
    values(target_tenant,current_uid,'tenant.branding_updated','tenant',target_tenant::text,before_branding,
      jsonb_build_object('display_name',trim(new_display_name),'primary_color',new_primary_color,'secondary_color',new_secondary_color,'logo_path',new_logo_path,'pharmacy_photo_path',new_pharmacy_photo_path,'receipt_footer',new_receipt_footer));
end;
$_$;


ALTER FUNCTION "public"."update_tenant_branding"("target_tenant" "uuid", "new_display_name" "text", "new_primary_color" "text", "new_secondary_color" "text", "new_receipt_footer" "text", "new_logo_path" "text", "new_pharmacy_photo_path" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."void_sale"("target_tenant" "uuid", "target_sale" "uuid", "void_reason" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
#variable_conflict use_variable
declare
  current_uid uuid:=auth.uid(); sale_row public.sales%rowtype; item record;
begin
  if current_uid is null then raise exception 'Authentication required'; end if;
  if length(trim(coalesce(void_reason,'')))<3 or length(trim(void_reason))>500 then raise exception 'A reason between 3 and 500 characters is required'; end if;
  select * into sale_row from public.sales s where s.id=target_sale and s.tenant_id=target_tenant for update;
  if not found then raise exception 'Sale not found'; end if;
  if sale_row.status<>'completed' then raise exception 'Only completed sales can be voided'; end if;
  if not public.can_operate_store(target_tenant,sale_row.store_id,array['owner','admin','manager']::public.member_role[]) then
    raise exception 'Manager role required to void a sale';
  end if;
  for item in select i.product_id,i.lot_id,sum(i.quantity)::integer as quantity
      from public.sale_items i where i.tenant_id=target_tenant and i.sale_id=target_sale
      group by i.product_id,i.lot_id order by i.product_id,i.lot_id
  loop
    insert into public.inventory_balances(tenant_id,store_id,product_id,on_hand)
      values(target_tenant,sale_row.store_id,item.product_id,item.quantity)
      on conflict(tenant_id,store_id,product_id) do update
        set on_hand=inventory_balances.on_hand+excluded.on_hand,updated_at=now();
    if item.lot_id is not null then
      update public.inventory_lot_balances set on_hand=on_hand+item.quantity,updated_at=now()
        where tenant_id=target_tenant and store_id=sale_row.store_id and product_id=item.product_id and lot_id=item.lot_id;
    end if;
    insert into public.inventory_movements(tenant_id,store_id,product_id,lot_id,movement_type,quantity_delta,reason,reference_type,reference_id,created_by)
      values(target_tenant,sale_row.store_id,item.product_id,item.lot_id,'void',item.quantity,trim(void_reason),'sale',target_sale,current_uid);
  end loop;
  update public.sales set status='voided',voided_at=now(),voided_by=current_uid,void_reason=trim(void_reason)
    where id=target_sale and tenant_id=target_tenant;
  insert into public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,reason,before_data,after_data)
    values(target_tenant,current_uid,'pos.sale_voided','sale',target_sale::text,trim(void_reason),
      jsonb_build_object('status','completed','total_xof',sale_row.total_xof),jsonb_build_object('status','voided'));
end;
$$;


ALTER FUNCTION "public"."void_sale"("target_tenant" "uuid", "target_sale" "uuid", "void_reason" "text") OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."audit_logs" (
    "id" bigint NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "actor_id" "uuid",
    "action" "text" NOT NULL,
    "entity_type" "text" NOT NULL,
    "entity_id" "text",
    "reason" "text",
    "before_data" "jsonb",
    "after_data" "jsonb",
    "occurred_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."audit_logs" OWNER TO "postgres";


ALTER TABLE "public"."audit_logs" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."audit_logs_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."cash_sessions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "store_id" "uuid" NOT NULL,
    "opened_by" "uuid" NOT NULL,
    "opened_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "opening_balance_xof" bigint DEFAULT 0 NOT NULL,
    "closed_by" "uuid",
    "closed_at" timestamp with time zone,
    "counted_total_xof" bigint,
    "notes" "text",
    CONSTRAINT "cash_sessions_check" CHECK ((("closed_at" IS NULL) = ("closed_by" IS NULL))),
    CONSTRAINT "cash_sessions_counted_total_xof_check" CHECK (("counted_total_xof" >= 0)),
    CONSTRAINT "cash_sessions_opening_balance_xof_check" CHECK (("opening_balance_xof" >= 0))
);


ALTER TABLE "public"."cash_sessions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."customers" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "display_name" "text" NOT NULL,
    "phone" "text",
    "email" "text",
    "birth_date" "date",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."customers" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."inventory_balances" (
    "tenant_id" "uuid" NOT NULL,
    "store_id" "uuid" NOT NULL,
    "product_id" "uuid" NOT NULL,
    "on_hand" integer DEFAULT 0 NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "inventory_balances_on_hand_check" CHECK (("on_hand" >= 0))
);


ALTER TABLE "public"."inventory_balances" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."inventory_lot_balances" (
    "tenant_id" "uuid" NOT NULL,
    "store_id" "uuid" NOT NULL,
    "product_id" "uuid" NOT NULL,
    "lot_id" "uuid" NOT NULL,
    "on_hand" integer DEFAULT 0 NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "inventory_lot_balances_on_hand_check" CHECK (("on_hand" >= 0))
);


ALTER TABLE "public"."inventory_lot_balances" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."inventory_movements" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "store_id" "uuid" NOT NULL,
    "product_id" "uuid" NOT NULL,
    "lot_id" "uuid",
    "movement_type" "text" NOT NULL,
    "quantity_delta" integer NOT NULL,
    "reason" "text",
    "reference_type" "text",
    "reference_id" "uuid",
    "created_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "inventory_movements_movement_type_check" CHECK (("movement_type" = ANY (ARRAY['opening'::"text", 'purchase'::"text", 'sale'::"text", 'return'::"text", 'adjustment'::"text", 'transfer_in'::"text", 'transfer_out'::"text", 'void'::"text"]))),
    CONSTRAINT "inventory_movements_quantity_delta_check" CHECK (("quantity_delta" <> 0))
);


ALTER TABLE "public"."inventory_movements" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."platform_admins" (
    "user_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."platform_admins" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."product_lots" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "product_id" "uuid" NOT NULL,
    "lot_code" "text" NOT NULL,
    "expiry_date" "date",
    "purchase_price_xof" bigint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "product_lots_purchase_price_xof_check" CHECK (("purchase_price_xof" >= 0))
);


ALTER TABLE "public"."product_lots" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."products" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "sku" "text",
    "barcode" "text",
    "name" "text" NOT NULL,
    "description" "text",
    "category" "text",
    "requires_prescription" boolean DEFAULT false NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "sale_price_xof" bigint DEFAULT 0 NOT NULL,
    "image_path" "text",
    CONSTRAINT "products_sale_price_xof_check" CHECK (("sale_price_xof" >= 0))
);


ALTER TABLE "public"."products" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."purchase_order_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "order_id" "uuid" NOT NULL,
    "product_id" "uuid" NOT NULL,
    "lot_id" "uuid",
    "quantity_ordered" integer NOT NULL,
    "quantity_received" integer DEFAULT 0 NOT NULL,
    "unit_cost_xof" bigint NOT NULL,
    CONSTRAINT "purchase_order_items_check" CHECK ((("quantity_received" >= 0) AND ("quantity_received" <= "quantity_ordered"))),
    CONSTRAINT "purchase_order_items_quantity_ordered_check" CHECK (("quantity_ordered" > 0)),
    CONSTRAINT "purchase_order_items_unit_cost_xof_check" CHECK (("unit_cost_xof" >= 0))
);


ALTER TABLE "public"."purchase_order_items" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."purchase_orders" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "store_id" "uuid" NOT NULL,
    "supplier_id" "uuid" NOT NULL,
    "status" "text" NOT NULL,
    "ordered_at" timestamp with time zone,
    "received_at" timestamp with time zone,
    "created_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "purchase_orders_status_check" CHECK (("status" = ANY (ARRAY['draft'::"text", 'ordered'::"text", 'partially_received'::"text", 'received'::"text", 'cancelled'::"text"])))
);


ALTER TABLE "public"."purchase_orders" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."sale_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "sale_id" "uuid" NOT NULL,
    "product_id" "uuid" NOT NULL,
    "lot_id" "uuid",
    "product_name_snapshot" "text" NOT NULL,
    "barcode_snapshot" "text",
    "quantity" integer NOT NULL,
    "unit_price_xof" bigint NOT NULL,
    "discount_xof" bigint DEFAULT 0 NOT NULL,
    "line_total_xof" bigint NOT NULL,
    CONSTRAINT "sale_items_discount_xof_check" CHECK (("discount_xof" >= 0)),
    CONSTRAINT "sale_items_line_total_xof_check" CHECK (("line_total_xof" >= 0)),
    CONSTRAINT "sale_items_quantity_check" CHECK (("quantity" > 0)),
    CONSTRAINT "sale_items_unit_price_xof_check" CHECK (("unit_price_xof" >= 0))
);


ALTER TABLE "public"."sale_items" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."sale_payments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "sale_id" "uuid" NOT NULL,
    "method" "public"."payment_method" NOT NULL,
    "amount_xof" bigint NOT NULL,
    "provider_label" "text",
    "reference" "text",
    "card_approval_code" "text",
    "manually_confirmed_by" "uuid" NOT NULL,
    "manually_confirmed_at" timestamp with time zone NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "cash_received_xof" bigint,
    "change_xof" bigint,
    CONSTRAINT "sale_payments_amount_xof_check" CHECK (("amount_xof" > 0)),
    CONSTRAINT "sale_payments_cash_received_xof_check" CHECK ((("cash_received_xof" IS NULL) OR ("cash_received_xof" >= 0))),
    CONSTRAINT "sale_payments_change_xof_check" CHECK ((("change_xof" IS NULL) OR ("change_xof" >= 0)))
);


ALTER TABLE "public"."sale_payments" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."sales" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "store_id" "uuid" NOT NULL,
    "local_operation_id" "uuid" NOT NULL,
    "terminal_id" "text" NOT NULL,
    "status" "public"."sale_status" DEFAULT 'completed'::"public"."sale_status" NOT NULL,
    "seller_id" "uuid" NOT NULL,
    "customer_id" "uuid",
    "subtotal_xof" bigint NOT NULL,
    "discount_xof" bigint DEFAULT 0 NOT NULL,
    "total_xof" bigint NOT NULL,
    "sold_at" timestamp with time zone NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "voided_at" timestamp with time zone,
    "voided_by" "uuid",
    "void_reason" "text",
    CONSTRAINT "sales_discount_xof_check" CHECK (("discount_xof" >= 0)),
    CONSTRAINT "sales_subtotal_xof_check" CHECK (("subtotal_xof" >= 0)),
    CONSTRAINT "sales_total_xof_check" CHECK (("total_xof" >= 0))
);


ALTER TABLE "public"."sales" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."stores" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "code" "text" NOT NULL,
    "name" "text" NOT NULL,
    "tax_id" "text",
    "address" "text",
    "phone" "text",
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."stores" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."suppliers" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "contact_name" "text",
    "phone" "text",
    "email" "text",
    "tax_id" "text",
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."suppliers" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."sync_operations" (
    "tenant_id" "uuid" NOT NULL,
    "operation_id" "uuid" NOT NULL,
    "terminal_id" "text" NOT NULL,
    "actor_id" "uuid" NOT NULL,
    "operation_type" "text" NOT NULL,
    "payload_hash" "text" NOT NULL,
    "result" "jsonb",
    "received_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."sync_operations" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."tenant_branding" (
    "tenant_id" "uuid" NOT NULL,
    "logo_path" "text",
    "pharmacy_photo_path" "text",
    "primary_color" "text" DEFAULT '#087f5b'::"text" NOT NULL,
    "secondary_color" "text" DEFAULT '#12332b'::"text" NOT NULL,
    "receipt_footer" "text",
    "updated_by" "uuid",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "tenant_branding_primary_color_check" CHECK (("primary_color" ~ '^#[0-9A-Fa-f]{6}$'::"text")),
    CONSTRAINT "tenant_branding_secondary_color_check" CHECK (("secondary_color" ~ '^#[0-9A-Fa-f]{6}$'::"text"))
);


ALTER TABLE "public"."tenant_branding" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."tenant_members" (
    "tenant_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "role" "public"."member_role" DEFAULT 'viewer'::"public"."member_role" NOT NULL,
    "status" "public"."member_status" DEFAULT 'active'::"public"."member_status" NOT NULL,
    "store_id" "uuid",
    "display_name" "text" DEFAULT ''::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."tenant_members" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."tenants" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "slug" "text" NOT NULL,
    "legal_name" "text" NOT NULL,
    "display_name" "text" NOT NULL,
    "country_code" character(2) DEFAULT 'GW'::"bpchar" NOT NULL,
    "currency" character(3) DEFAULT 'XOF'::"bpchar" NOT NULL,
    "status" "public"."tenant_status" DEFAULT 'active'::"public"."tenant_status" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "tenants_currency_check" CHECK (("currency" = 'XOF'::"bpchar")),
    CONSTRAINT "tenants_slug_check" CHECK (("slug" ~ '^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$'::"text"))
);


ALTER TABLE "public"."tenants" OWNER TO "postgres";


ALTER TABLE ONLY "public"."audit_logs"
    ADD CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."cash_sessions"
    ADD CONSTRAINT "cash_sessions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."customers"
    ADD CONSTRAINT "customers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."customers"
    ADD CONSTRAINT "customers_tenant_id_id_key" UNIQUE ("tenant_id", "id");



ALTER TABLE ONLY "public"."inventory_balances"
    ADD CONSTRAINT "inventory_balances_pkey" PRIMARY KEY ("tenant_id", "store_id", "product_id");



ALTER TABLE ONLY "public"."inventory_lot_balances"
    ADD CONSTRAINT "inventory_lot_balances_pkey" PRIMARY KEY ("tenant_id", "store_id", "product_id", "lot_id");



ALTER TABLE ONLY "public"."inventory_movements"
    ADD CONSTRAINT "inventory_movements_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."platform_admins"
    ADD CONSTRAINT "platform_admins_pkey" PRIMARY KEY ("user_id");



ALTER TABLE ONLY "public"."product_lots"
    ADD CONSTRAINT "product_lots_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."product_lots"
    ADD CONSTRAINT "product_lots_tenant_id_id_key" UNIQUE ("tenant_id", "id");



ALTER TABLE ONLY "public"."product_lots"
    ADD CONSTRAINT "product_lots_tenant_id_product_id_id_key" UNIQUE ("tenant_id", "product_id", "id");



ALTER TABLE ONLY "public"."product_lots"
    ADD CONSTRAINT "product_lots_tenant_id_product_id_lot_code_key" UNIQUE ("tenant_id", "product_id", "lot_code");



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_tenant_id_id_key" UNIQUE ("tenant_id", "id");



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_tenant_id_sku_key" UNIQUE ("tenant_id", "sku");



ALTER TABLE ONLY "public"."purchase_order_items"
    ADD CONSTRAINT "purchase_order_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."purchase_orders"
    ADD CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."purchase_orders"
    ADD CONSTRAINT "purchase_orders_tenant_id_id_key" UNIQUE ("tenant_id", "id");



ALTER TABLE ONLY "public"."sale_items"
    ADD CONSTRAINT "sale_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sale_payments"
    ADD CONSTRAINT "sale_payments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_tenant_id_id_key" UNIQUE ("tenant_id", "id");



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_tenant_id_terminal_id_local_operation_id_key" UNIQUE ("tenant_id", "terminal_id", "local_operation_id");



ALTER TABLE ONLY "public"."stores"
    ADD CONSTRAINT "stores_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."stores"
    ADD CONSTRAINT "stores_tenant_id_code_key" UNIQUE ("tenant_id", "code");



ALTER TABLE ONLY "public"."stores"
    ADD CONSTRAINT "stores_tenant_id_id_key" UNIQUE ("tenant_id", "id");



ALTER TABLE ONLY "public"."suppliers"
    ADD CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."suppliers"
    ADD CONSTRAINT "suppliers_tenant_id_id_key" UNIQUE ("tenant_id", "id");



ALTER TABLE ONLY "public"."sync_operations"
    ADD CONSTRAINT "sync_operations_pkey" PRIMARY KEY ("tenant_id", "operation_id");



ALTER TABLE ONLY "public"."tenant_branding"
    ADD CONSTRAINT "tenant_branding_pkey" PRIMARY KEY ("tenant_id");



ALTER TABLE ONLY "public"."tenant_members"
    ADD CONSTRAINT "tenant_members_pkey" PRIMARY KEY ("tenant_id", "user_id");



ALTER TABLE ONLY "public"."tenants"
    ADD CONSTRAINT "tenants_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tenants"
    ADD CONSTRAINT "tenants_slug_key" UNIQUE ("slug");



CREATE INDEX "audit_logs_tenant_time_idx" ON "public"."audit_logs" USING "btree" ("tenant_id", "occurred_at" DESC);



CREATE UNIQUE INDEX "cash_sessions_one_open_per_store" ON "public"."cash_sessions" USING "btree" ("tenant_id", "store_id") WHERE ("closed_at" IS NULL);



CREATE INDEX "customers_name_idx" ON "public"."customers" USING "btree" ("tenant_id", "lower"("display_name"));



CREATE INDEX "inventory_balances_product_idx" ON "public"."inventory_balances" USING "btree" ("tenant_id", "product_id", "store_id");



CREATE INDEX "inventory_lot_balances_expiry_idx" ON "public"."inventory_lot_balances" USING "btree" ("tenant_id", "store_id", "product_id", "lot_id");



CREATE INDEX "inventory_stock_lookup" ON "public"."inventory_movements" USING "btree" ("tenant_id", "store_id", "product_id", "lot_id", "created_at" DESC);



CREATE INDEX "product_lots_expiry_idx" ON "public"."product_lots" USING "btree" ("tenant_id", "expiry_date");



CREATE INDEX "products_barcode_idx" ON "public"."products" USING "btree" ("tenant_id", "barcode") WHERE ("barcode" IS NOT NULL);



CREATE INDEX "products_name_idx" ON "public"."products" USING "btree" ("tenant_id", "lower"("name"));



CREATE UNIQUE INDEX "products_tenant_barcode_uidx" ON "public"."products" USING "btree" ("tenant_id", "barcode") WHERE ("barcode" IS NOT NULL);



CREATE INDEX "sale_items_product_idx" ON "public"."sale_items" USING "btree" ("tenant_id", "product_id");



CREATE INDEX "sale_payments_sale_idx" ON "public"."sale_payments" USING "btree" ("tenant_id", "sale_id");



CREATE INDEX "sales_store_date_idx" ON "public"."sales" USING "btree" ("tenant_id", "store_id", "sold_at" DESC);



CREATE INDEX "sales_tenant_date_idx" ON "public"."sales" USING "btree" ("tenant_id", "sold_at" DESC);



CREATE INDEX "tenant_members_user_idx" ON "public"."tenant_members" USING "btree" ("user_id", "status");



CREATE OR REPLACE TRIGGER "product_catalog_audit" AFTER INSERT OR UPDATE OF "name", "sku", "barcode", "sale_price_xof", "is_active", "image_path" ON "public"."products" FOR EACH ROW EXECUTE FUNCTION "public"."audit_product_catalog_change"();



CREATE OR REPLACE TRIGGER "store_change_audit" AFTER INSERT OR UPDATE OF "code", "name", "tax_id", "address", "phone", "is_active" ON "public"."stores" FOR EACH ROW EXECUTE FUNCTION "public"."audit_store_change"();



CREATE OR REPLACE TRIGGER "tenant_member_audit" AFTER INSERT OR UPDATE OF "role", "status", "store_id" ON "public"."tenant_members" FOR EACH ROW EXECUTE FUNCTION "public"."audit_tenant_member_change"();



ALTER TABLE ONLY "public"."audit_logs"
    ADD CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."audit_logs"
    ADD CONSTRAINT "audit_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."cash_sessions"
    ADD CONSTRAINT "cash_sessions_closed_by_fkey" FOREIGN KEY ("closed_by") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."cash_sessions"
    ADD CONSTRAINT "cash_sessions_opened_by_fkey" FOREIGN KEY ("opened_by") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."cash_sessions"
    ADD CONSTRAINT "cash_sessions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."cash_sessions"
    ADD CONSTRAINT "cash_sessions_tenant_id_store_id_fkey" FOREIGN KEY ("tenant_id", "store_id") REFERENCES "public"."stores"("tenant_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."customers"
    ADD CONSTRAINT "customers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."inventory_balances"
    ADD CONSTRAINT "inventory_balances_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."inventory_balances"
    ADD CONSTRAINT "inventory_balances_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "public"."products"("tenant_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."inventory_balances"
    ADD CONSTRAINT "inventory_balances_tenant_id_store_id_fkey" FOREIGN KEY ("tenant_id", "store_id") REFERENCES "public"."stores"("tenant_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."inventory_lot_balances"
    ADD CONSTRAINT "inventory_lot_balances_tenant_id_product_id_lot_id_fkey" FOREIGN KEY ("tenant_id", "product_id", "lot_id") REFERENCES "public"."product_lots"("tenant_id", "product_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."inventory_lot_balances"
    ADD CONSTRAINT "inventory_lot_balances_tenant_id_store_id_product_id_fkey" FOREIGN KEY ("tenant_id", "store_id", "product_id") REFERENCES "public"."inventory_balances"("tenant_id", "store_id", "product_id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."inventory_movements"
    ADD CONSTRAINT "inventory_movements_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."inventory_movements"
    ADD CONSTRAINT "inventory_movements_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."inventory_movements"
    ADD CONSTRAINT "inventory_movements_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "public"."products"("tenant_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."inventory_movements"
    ADD CONSTRAINT "inventory_movements_tenant_id_product_id_lot_id_fkey" FOREIGN KEY ("tenant_id", "product_id", "lot_id") REFERENCES "public"."product_lots"("tenant_id", "product_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."inventory_movements"
    ADD CONSTRAINT "inventory_movements_tenant_id_store_id_fkey" FOREIGN KEY ("tenant_id", "store_id") REFERENCES "public"."stores"("tenant_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."platform_admins"
    ADD CONSTRAINT "platform_admins_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."product_lots"
    ADD CONSTRAINT "product_lots_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."product_lots"
    ADD CONSTRAINT "product_lots_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "public"."products"("tenant_id", "id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."purchase_order_items"
    ADD CONSTRAINT "purchase_order_items_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "public"."purchase_orders"("tenant_id", "id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."purchase_order_items"
    ADD CONSTRAINT "purchase_order_items_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "public"."products"("tenant_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."purchase_order_items"
    ADD CONSTRAINT "purchase_order_items_tenant_id_product_id_lot_id_fkey" FOREIGN KEY ("tenant_id", "product_id", "lot_id") REFERENCES "public"."product_lots"("tenant_id", "product_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."purchase_orders"
    ADD CONSTRAINT "purchase_orders_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."purchase_orders"
    ADD CONSTRAINT "purchase_orders_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."purchase_orders"
    ADD CONSTRAINT "purchase_orders_tenant_id_store_id_fkey" FOREIGN KEY ("tenant_id", "store_id") REFERENCES "public"."stores"("tenant_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."purchase_orders"
    ADD CONSTRAINT "purchase_orders_tenant_id_supplier_id_fkey" FOREIGN KEY ("tenant_id", "supplier_id") REFERENCES "public"."suppliers"("tenant_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."sale_items"
    ADD CONSTRAINT "sale_items_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "public"."products"("tenant_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."sale_items"
    ADD CONSTRAINT "sale_items_tenant_id_product_id_lot_id_fkey" FOREIGN KEY ("tenant_id", "product_id", "lot_id") REFERENCES "public"."product_lots"("tenant_id", "product_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."sale_items"
    ADD CONSTRAINT "sale_items_tenant_id_sale_id_fkey" FOREIGN KEY ("tenant_id", "sale_id") REFERENCES "public"."sales"("tenant_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."sale_payments"
    ADD CONSTRAINT "sale_payments_manually_confirmed_by_fkey" FOREIGN KEY ("manually_confirmed_by") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."sale_payments"
    ADD CONSTRAINT "sale_payments_tenant_id_sale_id_fkey" FOREIGN KEY ("tenant_id", "sale_id") REFERENCES "public"."sales"("tenant_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "public"."customers"("tenant_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_tenant_id_store_id_fkey" FOREIGN KEY ("tenant_id", "store_id") REFERENCES "public"."stores"("tenant_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_voided_by_fkey" FOREIGN KEY ("voided_by") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."stores"
    ADD CONSTRAINT "stores_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."suppliers"
    ADD CONSTRAINT "suppliers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."sync_operations"
    ADD CONSTRAINT "sync_operations_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."sync_operations"
    ADD CONSTRAINT "sync_operations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."tenant_branding"
    ADD CONSTRAINT "tenant_branding_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."tenant_branding"
    ADD CONSTRAINT "tenant_branding_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."tenant_members"
    ADD CONSTRAINT "tenant_members_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."tenant_members"
    ADD CONSTRAINT "tenant_members_tenant_id_store_id_fkey" FOREIGN KEY ("tenant_id", "store_id") REFERENCES "public"."stores"("tenant_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."tenant_members"
    ADD CONSTRAINT "tenant_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



CREATE POLICY "audit_insert" ON "public"."audit_logs" FOR INSERT TO "authenticated" WITH CHECK ((("actor_id" = ( SELECT "auth"."uid"() AS "uid")) AND "public"."is_tenant_member"("tenant_id")));



ALTER TABLE "public"."audit_logs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "audit_read" ON "public"."audit_logs" FOR SELECT TO "authenticated" USING (("public"."is_platform_admin"() OR "public"."has_tenant_role"("tenant_id", ARRAY['owner'::"public"."member_role"])));



CREATE POLICY "balances_read" ON "public"."inventory_balances" FOR SELECT TO "authenticated" USING ("public"."can_operate_store"("tenant_id", "store_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role", 'pharmacist'::"public"."member_role", 'cashier'::"public"."member_role"]));



CREATE POLICY "branding_admin" ON "public"."tenant_branding" TO "authenticated" USING (("public"."is_platform_admin"() OR "public"."has_tenant_role"("tenant_id", ARRAY['owner'::"public"."member_role"]))) WITH CHECK (("public"."is_platform_admin"() OR "public"."has_tenant_role"("tenant_id", ARRAY['owner'::"public"."member_role"])));



CREATE POLICY "branding_read" ON "public"."tenant_branding" FOR SELECT TO "authenticated" USING (("public"."is_platform_admin"() OR "public"."is_tenant_member"("tenant_id")));



CREATE POLICY "cash_read" ON "public"."cash_sessions" FOR SELECT TO "authenticated" USING ("public"."has_store_role"("tenant_id", "store_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role", 'cashier'::"public"."member_role"]));



ALTER TABLE "public"."cash_sessions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "cash_write" ON "public"."cash_sessions" TO "authenticated" USING ("public"."has_store_role"("tenant_id", "store_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role", 'cashier'::"public"."member_role"])) WITH CHECK ("public"."has_store_role"("tenant_id", "store_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role", 'cashier'::"public"."member_role"]));



ALTER TABLE "public"."customers" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "customers_read" ON "public"."customers" FOR SELECT TO "authenticated" USING ("public"."is_tenant_member"("tenant_id"));



CREATE POLICY "customers_write" ON "public"."customers" TO "authenticated" USING ("public"."has_tenant_role"("tenant_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role", 'pharmacist'::"public"."member_role", 'cashier'::"public"."member_role"])) WITH CHECK ("public"."has_tenant_role"("tenant_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role", 'pharmacist'::"public"."member_role", 'cashier'::"public"."member_role"]));



ALTER TABLE "public"."inventory_balances" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."inventory_lot_balances" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "inventory_lot_balances_read" ON "public"."inventory_lot_balances" FOR SELECT TO "authenticated" USING ("public"."can_operate_store"("tenant_id", "store_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role", 'pharmacist'::"public"."member_role", 'cashier'::"public"."member_role"]));



ALTER TABLE "public"."inventory_movements" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "lots_read" ON "public"."product_lots" FOR SELECT TO "authenticated" USING ("public"."is_tenant_member"("tenant_id"));



CREATE POLICY "lots_write" ON "public"."product_lots" TO "authenticated" USING ("public"."has_tenant_role"("tenant_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role"])) WITH CHECK ("public"."has_tenant_role"("tenant_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role"]));



CREATE POLICY "members_read" ON "public"."tenant_members" FOR SELECT TO "authenticated" USING ((("user_id" = ( SELECT "auth"."uid"() AS "uid")) OR "public"."is_platform_admin"() OR "public"."has_tenant_role"("tenant_id", ARRAY['owner'::"public"."member_role"]) OR "public"."has_store_role"("tenant_id", "store_id", ARRAY['admin'::"public"."member_role"])));



CREATE POLICY "movements_insert" ON "public"."inventory_movements" FOR INSERT TO "authenticated" WITH CHECK ("public"."can_operate_store"("tenant_id", "store_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role"]));



CREATE POLICY "movements_read" ON "public"."inventory_movements" FOR SELECT TO "authenticated" USING ("public"."can_operate_store"("tenant_id", "store_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role", 'pharmacist'::"public"."member_role", 'cashier'::"public"."member_role"]));



CREATE POLICY "order_items_read" ON "public"."purchase_order_items" FOR SELECT TO "authenticated" USING ("public"."has_purchase_order_store_role"("tenant_id", "order_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role"]));



CREATE POLICY "order_items_write" ON "public"."purchase_order_items" TO "authenticated" USING ("public"."has_purchase_order_store_role"("tenant_id", "order_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role"])) WITH CHECK ("public"."has_purchase_order_store_role"("tenant_id", "order_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role"]));



CREATE POLICY "orders_read" ON "public"."purchase_orders" FOR SELECT TO "authenticated" USING ("public"."can_operate_store"("tenant_id", "store_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role"]));



CREATE POLICY "orders_write" ON "public"."purchase_orders" TO "authenticated" USING ("public"."can_operate_store"("tenant_id", "store_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role"])) WITH CHECK ("public"."can_operate_store"("tenant_id", "store_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role"]));



CREATE POLICY "payments_insert" ON "public"."sale_payments" FOR INSERT TO "authenticated" WITH CHECK ((("manually_confirmed_by" = ( SELECT "auth"."uid"() AS "uid")) AND "public"."has_sale_store_role"("tenant_id", "sale_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role", 'pharmacist'::"public"."member_role", 'cashier'::"public"."member_role"])));



CREATE POLICY "payments_read" ON "public"."sale_payments" FOR SELECT TO "authenticated" USING ("public"."has_sale_store_role"("tenant_id", "sale_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role", 'pharmacist'::"public"."member_role", 'cashier'::"public"."member_role"]));



CREATE POLICY "platform_admin_self_read" ON "public"."platform_admins" FOR SELECT TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



ALTER TABLE "public"."platform_admins" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."product_lots" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."products" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "products_read" ON "public"."products" FOR SELECT TO "authenticated" USING ("public"."is_tenant_member"("tenant_id"));



CREATE POLICY "products_write" ON "public"."products" TO "authenticated" USING ("public"."has_tenant_role"("tenant_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role"])) WITH CHECK ("public"."has_tenant_role"("tenant_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role"]));



ALTER TABLE "public"."purchase_order_items" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."purchase_orders" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."sale_items" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "sale_items_insert" ON "public"."sale_items" FOR INSERT TO "authenticated" WITH CHECK ("public"."has_sale_store_role"("tenant_id", "sale_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role", 'pharmacist'::"public"."member_role", 'cashier'::"public"."member_role"]));



CREATE POLICY "sale_items_read" ON "public"."sale_items" FOR SELECT TO "authenticated" USING ("public"."has_sale_store_role"("tenant_id", "sale_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role", 'pharmacist'::"public"."member_role", 'cashier'::"public"."member_role"]));



ALTER TABLE "public"."sale_payments" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."sales" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "sales_insert" ON "public"."sales" FOR INSERT TO "authenticated" WITH CHECK ((("seller_id" = ( SELECT "auth"."uid"() AS "uid")) AND "public"."can_operate_store"("tenant_id", "store_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role", 'pharmacist'::"public"."member_role", 'cashier'::"public"."member_role"])));



CREATE POLICY "sales_read" ON "public"."sales" FOR SELECT TO "authenticated" USING ("public"."can_operate_store"("tenant_id", "store_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role", 'pharmacist'::"public"."member_role", 'cashier'::"public"."member_role"]));



CREATE POLICY "sales_update" ON "public"."sales" FOR UPDATE TO "authenticated" USING ("public"."can_operate_store"("tenant_id", "store_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role"])) WITH CHECK ("public"."can_operate_store"("tenant_id", "store_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role"]));



ALTER TABLE "public"."stores" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "stores_read" ON "public"."stores" FOR SELECT TO "authenticated" USING (("public"."is_platform_admin"() OR "public"."is_tenant_member"("tenant_id")));



CREATE POLICY "stores_write" ON "public"."stores" TO "authenticated" USING ("public"."has_store_role"("tenant_id", "id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role"])) WITH CHECK (("public"."is_platform_admin"() OR "public"."has_tenant_role"("tenant_id", ARRAY['owner'::"public"."member_role"]) OR "public"."has_store_role"("tenant_id", "id", ARRAY['admin'::"public"."member_role", 'manager'::"public"."member_role"])));



ALTER TABLE "public"."suppliers" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "suppliers_read" ON "public"."suppliers" FOR SELECT TO "authenticated" USING ("public"."has_tenant_role"("tenant_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role"]));



CREATE POLICY "suppliers_write" ON "public"."suppliers" TO "authenticated" USING ("public"."has_tenant_role"("tenant_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role"])) WITH CHECK ("public"."has_tenant_role"("tenant_id", ARRAY['owner'::"public"."member_role", 'admin'::"public"."member_role", 'manager'::"public"."member_role"]));



CREATE POLICY "sync_insert" ON "public"."sync_operations" FOR INSERT TO "authenticated" WITH CHECK ((("actor_id" = ( SELECT "auth"."uid"() AS "uid")) AND "public"."is_tenant_member"("tenant_id")));



ALTER TABLE "public"."sync_operations" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "sync_read" ON "public"."sync_operations" FOR SELECT TO "authenticated" USING ((("actor_id" = ( SELECT "auth"."uid"() AS "uid")) AND "public"."is_tenant_member"("tenant_id")));



ALTER TABLE "public"."tenant_branding" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."tenant_members" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "tenant_read" ON "public"."tenants" FOR SELECT TO "authenticated" USING (("public"."is_platform_admin"() OR "public"."is_tenant_member"("id")));



CREATE POLICY "tenant_update" ON "public"."tenants" FOR UPDATE TO "authenticated" USING (("public"."is_platform_admin"() OR "public"."has_tenant_role"("id", ARRAY['owner'::"public"."member_role"]))) WITH CHECK (("public"."is_platform_admin"() OR "public"."has_tenant_role"("id", ARRAY['owner'::"public"."member_role"])));



ALTER TABLE "public"."tenants" ENABLE ROW LEVEL SECURITY;


GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";



REVOKE ALL ON FUNCTION "public"."accept_pending_membership"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."accept_pending_membership"() TO "anon";
GRANT ALL ON FUNCTION "public"."accept_pending_membership"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."accept_pending_membership"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."adjust_inventory_lot"("target_tenant" "uuid", "target_store" "uuid", "target_product" "uuid", "target_lot" "uuid", "quantity_delta" integer, "adjustment_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."adjust_inventory_lot"("target_tenant" "uuid", "target_store" "uuid", "target_product" "uuid", "target_lot" "uuid", "quantity_delta" integer, "adjustment_reason" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."adjust_inventory_lot"("target_tenant" "uuid", "target_store" "uuid", "target_product" "uuid", "target_lot" "uuid", "quantity_delta" integer, "adjustment_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."adjust_inventory_lot"("target_tenant" "uuid", "target_store" "uuid", "target_product" "uuid", "target_lot" "uuid", "quantity_delta" integer, "adjustment_reason" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."adjust_inventory_stock"("target_tenant" "uuid", "target_store" "uuid", "target_product" "uuid", "quantity_delta" integer, "adjustment_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."adjust_inventory_stock"("target_tenant" "uuid", "target_store" "uuid", "target_product" "uuid", "quantity_delta" integer, "adjustment_reason" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."adjust_inventory_stock"("target_tenant" "uuid", "target_store" "uuid", "target_product" "uuid", "quantity_delta" integer, "adjustment_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."adjust_inventory_stock"("target_tenant" "uuid", "target_store" "uuid", "target_product" "uuid", "quantity_delta" integer, "adjustment_reason" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."audit_product_catalog_change"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."audit_product_catalog_change"() TO "anon";
GRANT ALL ON FUNCTION "public"."audit_product_catalog_change"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."audit_product_catalog_change"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."audit_store_change"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."audit_store_change"() TO "anon";
GRANT ALL ON FUNCTION "public"."audit_store_change"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."audit_store_change"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."audit_tenant_member_change"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."audit_tenant_member_change"() TO "anon";
GRANT ALL ON FUNCTION "public"."audit_tenant_member_change"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."audit_tenant_member_change"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."bootstrap_tenant"("tenant_slug" "text", "pharmacy_name" "text", "owner_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."bootstrap_tenant"("tenant_slug" "text", "pharmacy_name" "text", "owner_name" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."bootstrap_tenant"("tenant_slug" "text", "pharmacy_name" "text", "owner_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."bootstrap_tenant"("tenant_slug" "text", "pharmacy_name" "text", "owner_name" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."brand_contrast_on_white"("color_hex" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."brand_contrast_on_white"("color_hex" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."brand_contrast_on_white"("color_hex" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."brand_contrast_on_white"("color_hex" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."can_operate_store"("target_tenant" "uuid", "target_store" "uuid", "allowed" "public"."member_role"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."can_operate_store"("target_tenant" "uuid", "target_store" "uuid", "allowed" "public"."member_role"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."can_operate_store"("target_tenant" "uuid", "target_store" "uuid", "allowed" "public"."member_role"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_operate_store"("target_tenant" "uuid", "target_store" "uuid", "allowed" "public"."member_role"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."close_cash_session"("target_tenant" "uuid", "target_session" "uuid", "counted_amount" bigint, "close_notes" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."close_cash_session"("target_tenant" "uuid", "target_session" "uuid", "counted_amount" bigint, "close_notes" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."close_cash_session"("target_tenant" "uuid", "target_session" "uuid", "counted_amount" bigint, "close_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."close_cash_session"("target_tenant" "uuid", "target_session" "uuid", "counted_amount" bigint, "close_notes" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."complete_sale"("target_tenant" "uuid", "target_store" "uuid", "terminal_id" "text", "operation_id" "uuid", "cart_items" "jsonb", "payment_method" "public"."payment_method", "cash_received_xof" bigint, "payment_confirmed" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."complete_sale"("target_tenant" "uuid", "target_store" "uuid", "terminal_id" "text", "operation_id" "uuid", "cart_items" "jsonb", "payment_method" "public"."payment_method", "cash_received_xof" bigint, "payment_confirmed" boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."complete_sale"("target_tenant" "uuid", "target_store" "uuid", "terminal_id" "text", "operation_id" "uuid", "cart_items" "jsonb", "payment_method" "public"."payment_method", "cash_received_xof" bigint, "payment_confirmed" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."complete_sale_checked"("target_tenant" "uuid", "target_store" "uuid", "terminal_id" "text", "operation_id" "uuid", "cart_items" "jsonb", "payment_method" "public"."payment_method", "cash_received_xof" bigint, "payment_confirmed" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."complete_sale_checked"("target_tenant" "uuid", "target_store" "uuid", "terminal_id" "text", "operation_id" "uuid", "cart_items" "jsonb", "payment_method" "public"."payment_method", "cash_received_xof" bigint, "payment_confirmed" boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."complete_sale_checked"("target_tenant" "uuid", "target_store" "uuid", "terminal_id" "text", "operation_id" "uuid", "cart_items" "jsonb", "payment_method" "public"."payment_method", "cash_received_xof" bigint, "payment_confirmed" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."complete_sale_checked"("target_tenant" "uuid", "target_store" "uuid", "terminal_id" "text", "operation_id" "uuid", "cart_items" "jsonb", "payment_method" "public"."payment_method", "cash_received_xof" bigint, "payment_confirmed" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_product_with_stock"("target_tenant" "uuid", "target_store" "uuid", "product_id" "uuid", "product_name" "text", "product_barcode" "text", "unit_price_xof" bigint, "initial_quantity" integer, "image_path" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_product_with_stock"("target_tenant" "uuid", "target_store" "uuid", "product_id" "uuid", "product_name" "text", "product_barcode" "text", "unit_price_xof" bigint, "initial_quantity" integer, "image_path" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."create_product_with_stock"("target_tenant" "uuid", "target_store" "uuid", "product_id" "uuid", "product_name" "text", "product_barcode" "text", "unit_price_xof" bigint, "initial_quantity" integer, "image_path" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_product_with_stock"("target_tenant" "uuid", "target_store" "uuid", "product_id" "uuid", "product_name" "text", "product_barcode" "text", "unit_price_xof" bigint, "initial_quantity" integer, "image_path" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_dashboard_summary"("target_tenant" "uuid", "target_store" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_dashboard_summary"("target_tenant" "uuid", "target_store" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_dashboard_summary"("target_tenant" "uuid", "target_store" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_dashboard_summary"("target_tenant" "uuid", "target_store" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_store_report"("target_tenant" "uuid", "target_store" "uuid", "period_start" "date", "period_end" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_store_report"("target_tenant" "uuid", "target_store" "uuid", "period_start" "date", "period_end" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."get_store_report"("target_tenant" "uuid", "target_store" "uuid", "period_start" "date", "period_end" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_store_report"("target_tenant" "uuid", "target_store" "uuid", "period_start" "date", "period_end" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."has_admin_assurance"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."has_admin_assurance"() TO "anon";
GRANT ALL ON FUNCTION "public"."has_admin_assurance"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."has_admin_assurance"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."has_purchase_order_store_role"("target_tenant" "uuid", "target_order" "uuid", "allowed" "public"."member_role"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."has_purchase_order_store_role"("target_tenant" "uuid", "target_order" "uuid", "allowed" "public"."member_role"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."has_purchase_order_store_role"("target_tenant" "uuid", "target_order" "uuid", "allowed" "public"."member_role"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."has_purchase_order_store_role"("target_tenant" "uuid", "target_order" "uuid", "allowed" "public"."member_role"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."has_sale_store_role"("target_tenant" "uuid", "target_sale" "uuid", "allowed" "public"."member_role"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."has_sale_store_role"("target_tenant" "uuid", "target_sale" "uuid", "allowed" "public"."member_role"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."has_sale_store_role"("target_tenant" "uuid", "target_sale" "uuid", "allowed" "public"."member_role"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."has_sale_store_role"("target_tenant" "uuid", "target_sale" "uuid", "allowed" "public"."member_role"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."has_store_role"("target_tenant" "uuid", "target_store" "uuid", "allowed" "public"."member_role"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."has_store_role"("target_tenant" "uuid", "target_store" "uuid", "allowed" "public"."member_role"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."has_store_role"("target_tenant" "uuid", "target_store" "uuid", "allowed" "public"."member_role"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."has_store_role"("target_tenant" "uuid", "target_store" "uuid", "allowed" "public"."member_role"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."has_tenant_role"("target_tenant" "uuid", "allowed" "public"."member_role"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."has_tenant_role"("target_tenant" "uuid", "allowed" "public"."member_role"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."has_tenant_role"("target_tenant" "uuid", "allowed" "public"."member_role"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."has_tenant_role"("target_tenant" "uuid", "allowed" "public"."member_role"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_platform_admin"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_platform_admin"() TO "anon";
GRANT ALL ON FUNCTION "public"."is_platform_admin"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_platform_admin"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_tenant_member"("target_tenant" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_tenant_member"("target_tenant" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."is_tenant_member"("target_tenant" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_tenant_member"("target_tenant" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."link_tenant_member"("target_tenant" "uuid", "target_store" "uuid", "member_email" "text", "member_role" "public"."member_role") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."link_tenant_member"("target_tenant" "uuid", "target_store" "uuid", "member_email" "text", "member_role" "public"."member_role") TO "anon";
GRANT ALL ON FUNCTION "public"."link_tenant_member"("target_tenant" "uuid", "target_store" "uuid", "member_email" "text", "member_role" "public"."member_role") TO "authenticated";
GRANT ALL ON FUNCTION "public"."link_tenant_member"("target_tenant" "uuid", "target_store" "uuid", "member_email" "text", "member_role" "public"."member_role") TO "service_role";



REVOKE ALL ON FUNCTION "public"."list_tenant_members"("target_tenant" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_tenant_members"("target_tenant" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."list_tenant_members"("target_tenant" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_tenant_members"("target_tenant" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."open_cash_session"("target_tenant" "uuid", "target_store" "uuid", "opening_amount" bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."open_cash_session"("target_tenant" "uuid", "target_store" "uuid", "opening_amount" bigint) TO "anon";
GRANT ALL ON FUNCTION "public"."open_cash_session"("target_tenant" "uuid", "target_store" "uuid", "opening_amount" bigint) TO "authenticated";
GRANT ALL ON FUNCTION "public"."open_cash_session"("target_tenant" "uuid", "target_store" "uuid", "opening_amount" bigint) TO "service_role";



REVOKE ALL ON FUNCTION "public"."platform_create_tenant"("tenant_slug" "text", "pharmacy_name" "text", "owner_email" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."platform_create_tenant"("tenant_slug" "text", "pharmacy_name" "text", "owner_email" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."platform_create_tenant"("tenant_slug" "text", "pharmacy_name" "text", "owner_email" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."platform_create_tenant"("tenant_slug" "text", "pharmacy_name" "text", "owner_email" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."receive_product_lot"("target_tenant" "uuid", "target_store" "uuid", "target_product" "uuid", "lot_code" "text", "expiry_date" "date", "received_quantity" integer, "purchase_price_xof" bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."receive_product_lot"("target_tenant" "uuid", "target_store" "uuid", "target_product" "uuid", "lot_code" "text", "expiry_date" "date", "received_quantity" integer, "purchase_price_xof" bigint) TO "anon";
GRANT ALL ON FUNCTION "public"."receive_product_lot"("target_tenant" "uuid", "target_store" "uuid", "target_product" "uuid", "lot_code" "text", "expiry_date" "date", "received_quantity" integer, "purchase_price_xof" bigint) TO "authenticated";
GRANT ALL ON FUNCTION "public"."receive_product_lot"("target_tenant" "uuid", "target_store" "uuid", "target_product" "uuid", "lot_code" "text", "expiry_date" "date", "received_quantity" integer, "purchase_price_xof" bigint) TO "service_role";



REVOKE ALL ON FUNCTION "public"."receive_purchase_order"("target_tenant" "uuid", "target_store" "uuid", "target_supplier" "uuid", "order_items" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."receive_purchase_order"("target_tenant" "uuid", "target_store" "uuid", "target_supplier" "uuid", "order_items" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."receive_purchase_order"("target_tenant" "uuid", "target_store" "uuid", "target_supplier" "uuid", "order_items" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."receive_purchase_order"("target_tenant" "uuid", "target_store" "uuid", "target_supplier" "uuid", "order_items" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."record_tenant_export"("target_tenant" "uuid", "table_counts" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."record_tenant_export"("target_tenant" "uuid", "table_counts" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."record_tenant_export"("target_tenant" "uuid", "table_counts" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."record_tenant_export"("target_tenant" "uuid", "table_counts" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_tenant_member_access"("target_tenant" "uuid", "target_store" "uuid", "target_user" "uuid", "new_role" "public"."member_role", "change_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_tenant_member_access"("target_tenant" "uuid", "target_store" "uuid", "target_user" "uuid", "new_role" "public"."member_role", "change_reason" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."set_tenant_member_access"("target_tenant" "uuid", "target_store" "uuid", "target_user" "uuid", "new_role" "public"."member_role", "change_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_tenant_member_access"("target_tenant" "uuid", "target_store" "uuid", "target_user" "uuid", "new_role" "public"."member_role", "change_reason" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_tenant_member_status"("target_tenant" "uuid", "target_user" "uuid", "new_status" "public"."member_status", "change_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_tenant_member_status"("target_tenant" "uuid", "target_user" "uuid", "new_status" "public"."member_status", "change_reason" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."set_tenant_member_status"("target_tenant" "uuid", "target_user" "uuid", "new_status" "public"."member_status", "change_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_tenant_member_status"("target_tenant" "uuid", "target_user" "uuid", "new_status" "public"."member_status", "change_reason" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."storage_path_tenant_id"("object_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."storage_path_tenant_id"("object_name" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."storage_path_tenant_id"("object_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."storage_path_tenant_id"("object_name" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."update_tenant_branding"("target_tenant" "uuid", "new_display_name" "text", "new_primary_color" "text", "new_secondary_color" "text", "new_receipt_footer" "text", "new_logo_path" "text", "new_pharmacy_photo_path" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_tenant_branding"("target_tenant" "uuid", "new_display_name" "text", "new_primary_color" "text", "new_secondary_color" "text", "new_receipt_footer" "text", "new_logo_path" "text", "new_pharmacy_photo_path" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."update_tenant_branding"("target_tenant" "uuid", "new_display_name" "text", "new_primary_color" "text", "new_secondary_color" "text", "new_receipt_footer" "text", "new_logo_path" "text", "new_pharmacy_photo_path" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_tenant_branding"("target_tenant" "uuid", "new_display_name" "text", "new_primary_color" "text", "new_secondary_color" "text", "new_receipt_footer" "text", "new_logo_path" "text", "new_pharmacy_photo_path" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."void_sale"("target_tenant" "uuid", "target_sale" "uuid", "void_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."void_sale"("target_tenant" "uuid", "target_sale" "uuid", "void_reason" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."void_sale"("target_tenant" "uuid", "target_sale" "uuid", "void_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."void_sale"("target_tenant" "uuid", "target_sale" "uuid", "void_reason" "text") TO "service_role";



GRANT ALL ON TABLE "public"."audit_logs" TO "anon";
GRANT ALL ON TABLE "public"."audit_logs" TO "authenticated";
GRANT ALL ON TABLE "public"."audit_logs" TO "service_role";



GRANT ALL ON SEQUENCE "public"."audit_logs_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."audit_logs_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."audit_logs_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."cash_sessions" TO "anon";
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."cash_sessions" TO "authenticated";
GRANT ALL ON TABLE "public"."cash_sessions" TO "service_role";



GRANT ALL ON TABLE "public"."customers" TO "anon";
GRANT ALL ON TABLE "public"."customers" TO "authenticated";
GRANT ALL ON TABLE "public"."customers" TO "service_role";



GRANT ALL ON TABLE "public"."inventory_balances" TO "anon";
GRANT ALL ON TABLE "public"."inventory_balances" TO "authenticated";
GRANT ALL ON TABLE "public"."inventory_balances" TO "service_role";



GRANT ALL ON TABLE "public"."inventory_lot_balances" TO "anon";
GRANT ALL ON TABLE "public"."inventory_lot_balances" TO "authenticated";
GRANT ALL ON TABLE "public"."inventory_lot_balances" TO "service_role";



GRANT ALL ON TABLE "public"."inventory_movements" TO "anon";
GRANT ALL ON TABLE "public"."inventory_movements" TO "authenticated";
GRANT ALL ON TABLE "public"."inventory_movements" TO "service_role";



GRANT ALL ON TABLE "public"."platform_admins" TO "anon";
GRANT ALL ON TABLE "public"."platform_admins" TO "authenticated";
GRANT ALL ON TABLE "public"."platform_admins" TO "service_role";



GRANT ALL ON TABLE "public"."product_lots" TO "anon";
GRANT ALL ON TABLE "public"."product_lots" TO "authenticated";
GRANT ALL ON TABLE "public"."product_lots" TO "service_role";



GRANT ALL ON TABLE "public"."products" TO "anon";
GRANT ALL ON TABLE "public"."products" TO "authenticated";
GRANT ALL ON TABLE "public"."products" TO "service_role";



GRANT ALL ON TABLE "public"."purchase_order_items" TO "anon";
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."purchase_order_items" TO "authenticated";
GRANT ALL ON TABLE "public"."purchase_order_items" TO "service_role";



GRANT ALL ON TABLE "public"."purchase_orders" TO "anon";
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."purchase_orders" TO "authenticated";
GRANT ALL ON TABLE "public"."purchase_orders" TO "service_role";



GRANT ALL ON TABLE "public"."sale_items" TO "anon";
GRANT ALL ON TABLE "public"."sale_items" TO "authenticated";
GRANT ALL ON TABLE "public"."sale_items" TO "service_role";



GRANT ALL ON TABLE "public"."sale_payments" TO "anon";
GRANT ALL ON TABLE "public"."sale_payments" TO "authenticated";
GRANT ALL ON TABLE "public"."sale_payments" TO "service_role";



GRANT ALL ON TABLE "public"."sales" TO "anon";
GRANT ALL ON TABLE "public"."sales" TO "authenticated";
GRANT ALL ON TABLE "public"."sales" TO "service_role";



GRANT ALL ON TABLE "public"."stores" TO "anon";
GRANT ALL ON TABLE "public"."stores" TO "authenticated";
GRANT ALL ON TABLE "public"."stores" TO "service_role";



GRANT ALL ON TABLE "public"."suppliers" TO "anon";
GRANT ALL ON TABLE "public"."suppliers" TO "authenticated";
GRANT ALL ON TABLE "public"."suppliers" TO "service_role";



GRANT ALL ON TABLE "public"."sync_operations" TO "anon";
GRANT ALL ON TABLE "public"."sync_operations" TO "authenticated";
GRANT ALL ON TABLE "public"."sync_operations" TO "service_role";



GRANT ALL ON TABLE "public"."tenant_branding" TO "anon";
GRANT ALL ON TABLE "public"."tenant_branding" TO "authenticated";
GRANT ALL ON TABLE "public"."tenant_branding" TO "service_role";



GRANT ALL ON TABLE "public"."tenant_members" TO "anon";
GRANT ALL ON TABLE "public"."tenant_members" TO "authenticated";
GRANT ALL ON TABLE "public"."tenant_members" TO "service_role";



GRANT ALL ON TABLE "public"."tenants" TO "anon";
GRANT ALL ON TABLE "public"."tenants" TO "authenticated";
GRANT ALL ON TABLE "public"."tenants" TO "service_role";



ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";
