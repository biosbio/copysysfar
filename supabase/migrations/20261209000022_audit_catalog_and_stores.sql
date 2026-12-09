create or replace function public.audit_product_catalog_change()
returns trigger language plpgsql security definer set search_path = '' as $$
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
revoke all on function public.audit_product_catalog_change() from public;
create trigger product_catalog_audit after insert or update of name,sku,barcode,sale_price_xof,is_active,image_path on public.products
  for each row execute function public.audit_product_catalog_change();

create or replace function public.audit_store_change()
returns trigger language plpgsql security definer set search_path = '' as $$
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
revoke all on function public.audit_store_change() from public;
create trigger store_change_audit after insert or update of code,name,tax_id,address,phone,is_active on public.stores
  for each row execute function public.audit_store_change();
