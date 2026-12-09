-- Branch administrators may manage their assigned unit, not the whole tenant.
drop policy members_read on public.tenant_members;
create policy members_read on public.tenant_members for select to authenticated
  using (user_id=(select auth.uid())
    or public.is_platform_admin()
    or public.has_tenant_role(tenant_id,array['owner']::public.member_role[])
    or public.has_store_role(tenant_id,store_id,array['admin']::public.member_role[]));

create or replace function public.link_tenant_member(target_tenant uuid, target_store uuid, member_email text, member_role public.member_role)
returns uuid language plpgsql security definer set search_path = '' as $$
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
revoke all on function public.link_tenant_member(uuid,uuid,text,public.member_role) from public;
grant execute on function public.link_tenant_member(uuid,uuid,text,public.member_role) to authenticated;

create or replace function public.list_tenant_members(target_tenant uuid)
returns table(user_id uuid,email text,display_name text,role public.member_role,store_id uuid,status public.member_status)
language plpgsql security definer set search_path = '' as $$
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
revoke all on function public.list_tenant_members(uuid) from public;
grant execute on function public.list_tenant_members(uuid) to authenticated;
