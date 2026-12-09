-- Operational flows: reversals, till sessions, purchase receipts, reporting and branding assets.
create unique index cash_sessions_one_open_per_store
  on public.cash_sessions(tenant_id,store_id) where closed_at is null;

revoke insert,update,delete on public.cash_sessions from authenticated;
revoke insert,update,delete on public.purchase_orders,public.purchase_order_items from authenticated;

drop policy cash_read on public.cash_sessions;
create policy cash_read on public.cash_sessions for select to authenticated
  using (public.has_store_role(tenant_id,store_id,array['owner','admin','manager','cashier']::public.member_role[]));
drop policy cash_write on public.cash_sessions;
create policy cash_write on public.cash_sessions for all to authenticated
  using (public.has_store_role(tenant_id,store_id,array['owner','admin','manager','cashier']::public.member_role[]))
  with check (public.has_store_role(tenant_id,store_id,array['owner','admin','manager','cashier']::public.member_role[]));

create or replace function public.open_cash_session(target_tenant uuid,target_store uuid,opening_amount bigint default 0)
returns uuid language plpgsql security definer set search_path = '' as $$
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
revoke all on function public.open_cash_session(uuid,uuid,bigint) from public;
grant execute on function public.open_cash_session(uuid,uuid,bigint) to authenticated;

create or replace function public.close_cash_session(target_tenant uuid,target_session uuid,counted_amount bigint,close_notes text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  current_uid uuid:=auth.uid(); session_row public.cash_sessions%rowtype;
  expected_amount bigint; variance_amount bigint; close_time timestamptz:=now();
begin
  if current_uid is null then raise exception 'Authentication required'; end if;
  if counted_amount is null or counted_amount<0 then raise exception 'Counted amount must be zero or greater'; end if;
  select * into session_row from public.cash_sessions c
    where c.id=target_session and c.tenant_id=target_tenant for update;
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
      nullif(left(trim(coalesce(close_notes,'')),500),'') ,
      jsonb_build_object('opening_balance_xof',session_row.opening_balance_xof),
      jsonb_build_object('expected_xof',expected_amount,'counted_xof',counted_amount,'variance_xof',variance_amount));
  return jsonb_build_object('session_id',target_session,'expected_xof',expected_amount,'counted_xof',counted_amount,'variance_xof',variance_amount);
end;
$$;
revoke all on function public.close_cash_session(uuid,uuid,bigint,text) from public;
grant execute on function public.close_cash_session(uuid,uuid,bigint,text) to authenticated;

create or replace function public.void_sale(target_tenant uuid,target_sale uuid,void_reason text)
returns void language plpgsql security definer set search_path = '' as $$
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
revoke all on function public.void_sale(uuid,uuid,text) from public;
grant execute on function public.void_sale(uuid,uuid,text) to authenticated;

create or replace function public.receive_purchase_order(
  target_tenant uuid,target_store uuid,target_supplier uuid,order_items jsonb
)
returns uuid language plpgsql security definer set search_path = '' as $$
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
revoke all on function public.receive_purchase_order(uuid,uuid,uuid,jsonb) from public;
grant execute on function public.receive_purchase_order(uuid,uuid,uuid,jsonb) to authenticated;

create or replace function public.get_store_report(
  target_tenant uuid,target_store uuid,period_start date,period_end date
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
revoke all on function public.get_store_report(uuid,uuid,date,date) from public;
grant execute on function public.get_store_report(uuid,uuid,date,date) to authenticated;

create or replace function public.update_tenant_branding(
  target_tenant uuid,new_display_name text,new_primary_color text,new_secondary_color text,
  new_receipt_footer text,new_logo_path text,new_pharmacy_photo_path text default null
)
returns void language plpgsql security definer set search_path = '' as $$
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
$$;
revoke all on function public.update_tenant_branding(uuid,text,text,text,text,text,text) from public;
grant execute on function public.update_tenant_branding(uuid,text,text,text,text,text,text) to authenticated;

create or replace function public.brand_contrast_on_white(color_hex text)
returns numeric language plpgsql immutable strict security invoker set search_path = '' as $$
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
$$;
revoke all on function public.brand_contrast_on_white(text) from public;

create or replace function public.accept_pending_membership()
returns uuid language plpgsql security definer set search_path = '' as $$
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
revoke all on function public.accept_pending_membership() from public;
grant execute on function public.accept_pending_membership() to authenticated;

create or replace function public.set_tenant_member_status(
  target_tenant uuid,target_user uuid,new_status public.member_status,change_reason text
)
returns void language plpgsql security definer set search_path = '' as $$
declare current_uid uuid:=auth.uid(); old_status public.member_status; old_role public.member_role;
begin
  if current_uid is null then raise exception 'Authentication required'; end if;
  if not public.has_tenant_role(target_tenant,array['owner','admin']::public.member_role[]) and not public.is_platform_admin() then
    raise exception 'Tenant administrator required';
  end if;
  if new_status not in ('active','suspended') then raise exception 'Only active/suspended status can be set here'; end if;
  if current_uid=target_user then raise exception 'You cannot change your own membership status'; end if;
  if length(trim(coalesce(change_reason,'')))<3 or length(trim(change_reason))>500 then raise exception 'A reason between 3 and 500 characters is required'; end if;
  select m.status,m.role into old_status,old_role from public.tenant_members m
    where m.tenant_id=target_tenant and m.user_id=target_user for update;
  if old_status is null then raise exception 'Member not found'; end if;
  if old_role='owner' then raise exception 'The owner membership cannot be changed here'; end if;
  update public.tenant_members set status=new_status,updated_at=now()
    where tenant_id=target_tenant and user_id=target_user;
  insert into public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,reason,before_data,after_data)
    values(target_tenant,current_uid,'team.member_status_changed','tenant_member',target_user::text,trim(change_reason),
      jsonb_build_object('status',old_status),jsonb_build_object('status',new_status));
end;
$$;
revoke all on function public.set_tenant_member_status(uuid,uuid,public.member_status,text) from public;
grant execute on function public.set_tenant_member_status(uuid,uuid,public.member_status,text) to authenticated;

create or replace function public.set_tenant_member_access(
  target_tenant uuid,target_store uuid,target_user uuid,new_role public.member_role,change_reason text
)
returns void language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare current_uid uuid:=auth.uid(); before_row jsonb; member_email text;
begin
  if current_uid is null then raise exception 'Authentication required'; end if;
  if not public.has_tenant_role(target_tenant,array['owner','admin']::public.member_role[]) and not public.is_platform_admin() then
    raise exception 'Tenant administrator required';
  end if;
  if current_uid=target_user then raise exception 'You cannot change your own membership access'; end if;
  if new_role not in ('admin','manager','pharmacist','cashier','viewer') then raise exception 'This role cannot be assigned'; end if;
  if target_store is not null and not exists(select 1 from public.stores s where s.id=target_store and s.tenant_id=target_tenant and s.is_active) then
    raise exception 'Active store does not belong to this pharmacy';
  end if;
  if length(trim(coalesce(change_reason,'')))<3 or length(trim(change_reason))>500 then raise exception 'A reason between 3 and 500 characters is required'; end if;
  if exists(select 1 from public.tenant_members m where m.user_id=target_user and m.tenant_id<>target_tenant and m.status='active') then
    raise exception 'This account already belongs to another pharmacy';
  end if;
  select jsonb_build_object('role',m.role,'status',m.status,'store_id',m.store_id),u.email::text into before_row,member_email
    from public.tenant_members m join auth.users u on u.id=m.user_id where m.tenant_id=target_tenant and m.user_id=target_user for update of m;
  if before_row is null then raise exception 'Member not found'; end if;
  if before_row->>'role'='owner' then raise exception 'The owner access cannot be changed here'; end if;
  update public.tenant_members set role=new_role,store_id=target_store,status='active',updated_at=now()
    where tenant_id=target_tenant and user_id=target_user;
  insert into public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,reason,before_data,after_data)
    values(target_tenant,current_uid,'team.member_access_changed','tenant_member',target_user::text,trim(change_reason),before_row,
      jsonb_build_object('role',new_role,'status','active','store_id',target_store,'email',member_email));
end;
$$;
revoke all on function public.set_tenant_member_access(uuid,uuid,uuid,public.member_role,text) from public;
grant execute on function public.set_tenant_member_access(uuid,uuid,uuid,public.member_role,text) to authenticated;
