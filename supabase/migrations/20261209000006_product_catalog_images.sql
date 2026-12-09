-- Persistent product catalog, XOF prices, initial stock and private image storage.
alter table public.products
  add column sale_price_xof bigint not null default 0 check (sale_price_xof >= 0),
  add column image_path text;

create unique index products_tenant_barcode_uidx
  on public.products(tenant_id,barcode) where barcode is not null;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('product-images','product-images',false,2097152,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
set public=false,file_size_limit=2097152,allowed_mime_types=array['image/jpeg','image/png','image/webp'];

create or replace function public.storage_path_tenant_id(object_name text)
returns uuid language sql immutable set search_path = '' as $$
  select case
    when split_part(object_name,'/',1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then split_part(object_name,'/',1)::uuid
    else null
  end;
$$;
revoke all on function public.storage_path_tenant_id(text) from public;
grant execute on function public.storage_path_tenant_id(text) to authenticated;

create policy product_images_read on storage.objects for select to authenticated
  using (bucket_id='product-images'
    and (public.is_platform_admin() or public.is_tenant_member(public.storage_path_tenant_id(name))));
create policy product_images_insert on storage.objects for insert to authenticated
  with check (bucket_id='product-images'
    and (public.is_platform_admin()
      or public.has_tenant_role(public.storage_path_tenant_id(name),array['owner','admin','manager']::public.member_role[])));
create policy product_images_update on storage.objects for update to authenticated
  using (bucket_id='product-images'
    and (public.is_platform_admin()
      or public.has_tenant_role(public.storage_path_tenant_id(name),array['owner','admin','manager']::public.member_role[])))
  with check (bucket_id='product-images'
    and (public.is_platform_admin()
      or public.has_tenant_role(public.storage_path_tenant_id(name),array['owner','admin','manager']::public.member_role[])));
create policy product_images_delete on storage.objects for delete to authenticated
  using (bucket_id='product-images'
    and (public.is_platform_admin()
      or public.has_tenant_role(public.storage_path_tenant_id(name),array['owner','admin','manager']::public.member_role[])));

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

  if initial_quantity>0 then
    insert into public.inventory_movements(tenant_id,store_id,product_id,movement_type,quantity_delta,reason,reference_type,reference_id,created_by)
      values(target_tenant,target_store,product_id,'opening',initial_quantity,'Stock inicial ao cadastrar produto','product',product_id,current_uid);
  end if;
  return product_id;
end;
$$;
revoke all on function public.create_product_with_stock(uuid,uuid,uuid,text,text,bigint,integer,text) from public;
grant execute on function public.create_product_with_stock(uuid,uuid,uuid,text,text,bigint,integer,text) to authenticated;
