-- The report distinguishes margin supported by traced purchase lots from units without purchase cost data.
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

create or replace function public.get_dashboard_summary(target_tenant uuid,target_store uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
revoke all on function public.get_dashboard_summary(uuid,uuid) from public;
grant execute on function public.get_dashboard_summary(uuid,uuid) to authenticated;
