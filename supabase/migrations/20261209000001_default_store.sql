-- Ensure every pharmacy has a principal store and active members have a default.
insert into public.stores(tenant_id, code, name)
select t.id, 'principal', t.display_name
from public.tenants t
where not exists (
  select 1 from public.stores s where s.tenant_id = t.id
)
on conflict (tenant_id, code) do nothing;

with default_stores as (
  select distinct on (tenant_id) tenant_id, id
  from public.stores
  order by tenant_id, (code = 'principal') desc, created_at, id
)
update public.tenant_members m
set store_id = s.id
from default_stores s
where s.tenant_id = m.tenant_id
  and m.store_id is null;

create or replace function public.bootstrap_tenant(tenant_slug text, pharmacy_name text, owner_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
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

revoke all on function public.bootstrap_tenant(text,text,text) from public;
grant execute on function public.bootstrap_tenant(text,text,text) to authenticated;
