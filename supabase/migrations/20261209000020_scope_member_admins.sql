-- A branch administrator may only manage members assigned to that same store.
-- The checked checkout is the only authenticated entry point for completed sales.
revoke execute on function public.complete_sale(uuid,uuid,text,uuid,jsonb,public.payment_method,bigint,boolean) from authenticated;

create or replace function public.set_tenant_member_status(
  target_tenant uuid,target_user uuid,new_status public.member_status,change_reason text
)
returns void language plpgsql security definer set search_path = '' as $$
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
revoke all on function public.set_tenant_member_status(uuid,uuid,public.member_status,text) from public;
grant execute on function public.set_tenant_member_status(uuid,uuid,public.member_status,text) to authenticated;

create or replace function public.set_tenant_member_access(
  target_tenant uuid,target_store uuid,target_user uuid,new_role public.member_role,change_reason text
)
returns void language plpgsql security definer set search_path = '' as $$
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
revoke all on function public.set_tenant_member_access(uuid,uuid,uuid,public.member_role,text) from public;
grant execute on function public.set_tenant_member_access(uuid,uuid,uuid,public.member_role,text) to authenticated;
