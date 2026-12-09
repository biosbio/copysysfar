insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('tenant-branding','tenant-branding',false,2097152,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=false,file_size_limit=2097152,allowed_mime_types=excluded.allowed_mime_types;

create policy tenant_branding_assets_read on storage.objects for select to authenticated
  using (bucket_id='tenant-branding' and (
    public.is_platform_admin() or public.is_tenant_member(public.storage_path_tenant_id(name))
  ));
create policy tenant_branding_assets_insert on storage.objects for insert to authenticated
  with check (bucket_id='tenant-branding' and (
    public.is_platform_admin() or public.has_tenant_role(public.storage_path_tenant_id(name),array['owner']::public.member_role[])
  ));
create policy tenant_branding_assets_update on storage.objects for update to authenticated
  using (bucket_id='tenant-branding' and (
    public.is_platform_admin() or public.has_tenant_role(public.storage_path_tenant_id(name),array['owner']::public.member_role[])
  ))
  with check (bucket_id='tenant-branding' and (
    public.is_platform_admin() or public.has_tenant_role(public.storage_path_tenant_id(name),array['owner']::public.member_role[])
  ));
create policy tenant_branding_assets_delete on storage.objects for delete to authenticated
  using (bucket_id='tenant-branding' and (
    public.is_platform_admin() or public.has_tenant_role(public.storage_path_tenant_id(name),array['owner']::public.member_role[])
  ));

create or replace function public.update_tenant_branding(
  target_tenant uuid,
  new_display_name text,
  new_primary_color text,
  new_secondary_color text,
  new_receipt_footer text,
  new_logo_path text
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  current_uid uuid := auth.uid();
  before_branding jsonb;
begin
  if current_uid is null then raise exception 'Authentication required'; end if;
  if not (public.is_platform_admin() or public.has_tenant_role(target_tenant,array['owner']::public.member_role[])) then
    raise exception 'Platform administrator or tenant owner required';
  end if;
  if length(trim(coalesce(new_display_name,'')))<2 or length(trim(new_display_name))>120 then raise exception 'Display name must contain 2 to 120 characters'; end if;
  if new_primary_color !~ '^#[0-9A-Fa-f]{6}$' or new_secondary_color !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'Invalid brand color'; end if;
  if new_receipt_footer is not null and length(new_receipt_footer)>300 then raise exception 'Receipt footer is too long'; end if;
  if new_logo_path is not null and (split_part(new_logo_path,'/',1)<>target_tenant::text or split_part(new_logo_path,'/',2)<>'branding') then
    raise exception 'Logo file must belong to this pharmacy';
  end if;

  select jsonb_build_object('display_name',t.display_name,'primary_color',b.primary_color,'secondary_color',b.secondary_color,'logo_path',b.logo_path,'receipt_footer',b.receipt_footer)
    into before_branding from public.tenants t left join public.tenant_branding b on b.tenant_id=t.id where t.id=target_tenant for update of t;
  if before_branding is null then raise exception 'Tenant not found'; end if;
  update public.tenants set display_name=trim(new_display_name),updated_at=now() where id=target_tenant;
  insert into public.tenant_branding(tenant_id,logo_path,primary_color,secondary_color,receipt_footer,updated_by,updated_at)
    values(target_tenant,new_logo_path,new_primary_color,new_secondary_color,nullif(trim(coalesce(new_receipt_footer,'')),''),current_uid,now())
    on conflict (tenant_id) do update set logo_path=excluded.logo_path,primary_color=excluded.primary_color,
      secondary_color=excluded.secondary_color,receipt_footer=excluded.receipt_footer,updated_by=excluded.updated_by,updated_at=now();
  insert into public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,before_data,after_data)
    values(target_tenant,current_uid,'tenant.branding_updated','tenant',target_tenant::text,before_branding,
      jsonb_build_object('display_name',trim(new_display_name),'primary_color',new_primary_color,'secondary_color',new_secondary_color,'logo_path',new_logo_path,'receipt_footer',new_receipt_footer));
end;
$$;
revoke all on function public.update_tenant_branding(uuid,text,text,text,text,text) from public;
grant execute on function public.update_tenant_branding(uuid,text,text,text,text,text) to authenticated;
