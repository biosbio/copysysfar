create or replace function public.audit_tenant_member_change()
returns trigger language plpgsql security definer set search_path = '' as $$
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
revoke all on function public.audit_tenant_member_change() from public;
create trigger tenant_member_audit after insert or update of role,status,store_id on public.tenant_members
  for each row execute function public.audit_tenant_member_change();

create or replace function public.record_tenant_export(target_tenant uuid,table_counts jsonb)
returns void language plpgsql security definer set search_path = '' as $$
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
revoke all on function public.record_tenant_export(uuid,jsonb) from public;
grant execute on function public.record_tenant_export(uuid,jsonb) to authenticated;
