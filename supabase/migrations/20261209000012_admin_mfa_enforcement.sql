-- Administrative access requires a verified Supabase Auth TOTP session (AAL2).
create or replace function public.has_admin_assurance()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((auth.jwt()->>'aal')='aal2',false);
$$;
revoke all on function public.has_admin_assurance() from public;
grant execute on function public.has_admin_assurance() to authenticated;

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.has_admin_assurance() and exists(
    select 1 from public.platform_admins p where p.user_id=(select auth.uid())
  );
$$;
revoke all on function public.is_platform_admin() from public;
grant execute on function public.is_platform_admin() to authenticated;

create or replace function public.has_tenant_role(target_tenant uuid, allowed public.member_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(
    select 1 from public.tenant_members m
    where m.tenant_id=target_tenant and m.user_id=(select auth.uid()) and m.status='active'
      and m.role=any(allowed)
      and (m.role not in ('owner','admin') or public.has_admin_assurance())
  );
$$;
revoke all on function public.has_tenant_role(uuid,public.member_role[]) from public;
grant execute on function public.has_tenant_role(uuid,public.member_role[]) to authenticated;

create or replace function public.has_store_role(target_tenant uuid, target_store uuid, allowed public.member_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_platform_admin() or exists(
    select 1 from public.tenant_members m
    where m.tenant_id=target_tenant and m.user_id=(select auth.uid()) and m.status='active'
      and m.role=any(allowed)
      and (m.role not in ('owner','admin') or public.has_admin_assurance())
      and (m.role='owner' or m.store_id is null or m.store_id=target_store)
  );
$$;
revoke all on function public.has_store_role(uuid,uuid,public.member_role[]) from public;
grant execute on function public.has_store_role(uuid,uuid,public.member_role[]) to authenticated;
