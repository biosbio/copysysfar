import { useState } from "react";
import { Download, LoaderCircle } from "lucide-react";
import { useToast } from "../hooks/useToast";
import { supabase } from "../lib/supabase";

const tables = [
  ["tenants", "id,slug,legal_name,display_name,country_code,currency,status,created_at,updated_at"],
  ["tenant_branding", "tenant_id,logo_path,pharmacy_photo_path,primary_color,secondary_color,receipt_footer,updated_at"],
  ["tenant_members", "tenant_id,user_id,display_name,role,store_id,status,created_at,updated_at"],
  ["stores", "id,tenant_id,code,name,tax_id,address,phone,is_active,created_at,updated_at"],
  ["products", "id,tenant_id,sku,barcode,name,is_active,sale_price_xof,image_path,created_at,updated_at"],
  ["product_lots", "id,tenant_id,product_id,lot_code,expiry_date,purchase_price_xof,created_at"],
  ["inventory_balances", "tenant_id,store_id,product_id,on_hand,updated_at"],
  ["inventory_lot_balances", "tenant_id,store_id,product_id,lot_id,on_hand,updated_at"],
  ["inventory_movements", "id,tenant_id,store_id,product_id,lot_id,movement_type,quantity_delta,reason,reference_type,reference_id,created_by,created_at"],
  ["customers", "id,tenant_id,display_name,phone,email,birth_date,created_at,updated_at"],
  ["suppliers", "id,tenant_id,name,contact_name,phone,email,tax_id,is_active,created_at"],
  ["purchase_orders", "id,tenant_id,store_id,supplier_id,status,ordered_at,received_at,created_by,created_at"],
  ["purchase_order_items", "id,tenant_id,order_id,product_id,lot_id,quantity_ordered,quantity_received,unit_cost_xof"],
  ["sales", "id,tenant_id,store_id,local_operation_id,terminal_id,status,seller_id,customer_id,subtotal_xof,discount_xof,total_xof,sold_at,created_at,voided_at,voided_by,void_reason"],
  ["sale_items", "id,tenant_id,sale_id,product_id,lot_id,product_name_snapshot,barcode_snapshot,quantity,unit_price_xof,discount_xof,line_total_xof"],
  ["sale_payments", "id,tenant_id,sale_id,method,amount_xof,provider_label,manually_confirmed_by,manually_confirmed_at,cash_received_xof,change_xof,created_at"],
  ["cash_sessions", "id,tenant_id,store_id,opened_by,opened_at,opening_balance_xof,closed_by,closed_at,counted_total_xof,notes"],
  ["audit_logs", "id,tenant_id,actor_id,action,entity_type,entity_id,reason,before_data,after_data,occurred_at"],
] as const;
const pageSize = 1000;

export default function TenantDataExport({ tenantId, tenantSlug, allowed }: { tenantId: string; tenantSlug: string; allowed: boolean }) {
  const { toast } = useToast();
  const [exporting, setExporting] = useState(false);
  const [status, setStatus] = useState("");

  const download = async () => {
    if (!allowed || exporting) return;
    setExporting(true);
    try {
      const datasets: Record<string, unknown[]> = {};
      for (const [table, columns] of tables) {
        const rows: unknown[] = [];
        let offset = 0;
        while (true) {
          setStatus(`Lendo ${table} · ${rows.length.toLocaleString("pt-PT")} registos`);
          const scopeColumn = table === "tenants" ? "id" : "tenant_id";
          const { data, error } = await supabase.from(table as never).select(columns as never).eq(scopeColumn as never, tenantId).range(offset, offset + pageSize - 1);
          if (error) throw new Error(`Falha ao exportar ${table}.`);
          const page = data ?? [];
          rows.push(...page);
          if (page.length < pageSize) break;
          offset += pageSize;
        }
        datasets[table] = rows;
      }
      const { error: auditError } = await supabase.rpc("record_tenant_export", {
        target_tenant: tenantId,
        table_counts: Object.fromEntries(Object.entries(datasets).map(([table, rows]) => [table, rows.length])),
      });
      if (auditError) throw new Error("Não foi possível registrar a exportação na auditoria.");
      const payload = {
        format: "farmabis-tenant-export",
        version: 1,
        exported_at: new Date().toISOString(),
        tenant_id: tenantId,
        data: datasets,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `farmabis-${tenantSlug || tenantId.slice(0, 8)}-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast("Exportação concluída", { description: "Os dados autorizados desta farmácia foram descarregados em JSON.", variant: "success" });
    } catch (error) {
      toast("Exportação incompleta", { description: error instanceof Error ? error.message : "Verifique sua ligação e permissões.", variant: "error" });
    } finally {
      setExporting(false);
      setStatus("");
    }
  };

  if (!allowed) return null;
  return <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-semibold text-slate-900">Exportar dados da farmácia</p><p className="mt-1 text-xs leading-5 text-slate-500">Inclui catálogo, acessos, estoque, vendas, compras, caixa e auditoria em JSON.</p>{status && <p aria-live="polite" className="mt-1 text-xs text-emerald-800">{status}</p>}</div><button className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-emerald-700 px-4 py-2.5 text-sm font-bold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50" disabled={exporting} onClick={() => void download()} type="button">{exporting ? <LoaderCircle className="animate-spin" size={16} /> : <Download size={16} />}{exporting ? "Exportando…" : "Descarregar dados"}</button></div>;
}
