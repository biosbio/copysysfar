import { useEffect, useState } from "react";
import { CalendarDays, ChevronDown, CircleAlert, ReceiptText } from "lucide-react";
import { useUser } from "../contexts/AuthContext";
import { useToast } from "../hooks/useToast";
import { supabase } from "../lib/supabase";

type Sale = { id: string; sold_at: string; total_xof: number; status: string; seller_id: string };
type SaleItem = { sale_id: string; product_name_snapshot: string; barcode_snapshot: string | null; lot_id: string | null; lot_code?: string; quantity: number; unit_price_xof: number; line_total_xof: number };
type SalePayment = { sale_id: string; method: string; amount_xof: number; cash_received_xof: number | null; change_xof: number | null };
type SaleView = Sale & { items: SaleItem[]; payment: SalePayment | null };
const pageSize = 40;
const methodNames: Record<string, string> = { cash: "Dinheiro", card: "Cartão", orange_money: "Orange Money", mobile_money: "Mobile Money" };
const formatCurrency = (value: number) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "XOF", maximumFractionDigits: 0 }).format(value);

export default function Vendas() {
  const user = useUser();
  const { toast } = useToast();
  const [sales, setSales] = useState<SaleView[]>([]);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [appliedRange, setAppliedRange] = useState({ from: "", to: "" });
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [voidingSale, setVoidingSale] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!user.tenantId || !user.lojaId) return () => { active = false; };
    let query = supabase.from("sales").select("id,sold_at,total_xof,status,seller_id")
      .eq("tenant_id", user.tenantId).eq("store_id", user.lojaId).order("sold_at", { ascending: false })
      .range(offset, offset + pageSize - 1);
    if (appliedRange.from) query = query.gte("sold_at", `${appliedRange.from}T00:00:00`);
    if (appliedRange.to) query = query.lte("sold_at", `${appliedRange.to}T23:59:59.999`);
    void query.then(async ({ data, error: salesError }) => {
      if (!active) return;
      if (salesError) {
        setError(true); setLoading(false); setLoadingMore(false); return;
      }
      const rows = (data ?? []) as Sale[];
      setHasMore(rows.length === pageSize);
      if (!rows.length) {
        if (offset === 0) setSales([]);
        setError(false); setLoading(false); setLoadingMore(false); return;
      }
      const ids = rows.map((sale) => sale.id);
      const [itemsResult, paymentResult] = await Promise.all([
        supabase.from("sale_items").select("sale_id,product_name_snapshot,barcode_snapshot,lot_id,quantity,unit_price_xof,line_total_xof").in("sale_id", ids),
        supabase.from("sale_payments").select("sale_id,method,amount_xof,cash_received_xof,change_xof").in("sale_id", ids),
      ]);
      if (!active) return;
      if (itemsResult.error || paymentResult.error) {
        setError(true); setLoading(false); setLoadingMore(false); return;
      }
      const lotIds = [...new Set(((itemsResult.data ?? []) as SaleItem[]).map((item) => item.lot_id).filter((id): id is string => Boolean(id)))];
      const lotResult = lotIds.length ? await supabase.from("product_lots").select("id,lot_code").in("id", lotIds) : { data: [], error: null };
      if (lotResult.error) {
        setError(true); setLoading(false); setLoadingMore(false); return;
      }
      const lotCodes = new Map((lotResult.data ?? []).map((lot) => [lot.id, lot.lot_code]));
      const itemsBySale = new Map<string, SaleItem[]>();
      for (const item of (itemsResult.data ?? []) as SaleItem[]) itemsBySale.set(item.sale_id, [...(itemsBySale.get(item.sale_id) ?? []), { ...item, lot_code: item.lot_id ? lotCodes.get(item.lot_id) : undefined }]);
      const paymentBySale = new Map((paymentResult.data ?? []).map((payment) => [payment.sale_id, payment as SalePayment]));
      const result = rows.map((sale) => ({ ...sale, items: itemsBySale.get(sale.id) ?? [], payment: paymentBySale.get(sale.id) ?? null }));
      setSales((current) => offset === 0 ? result : [...current, ...result]);
      setError(false); setLoading(false); setLoadingMore(false);
    });
    return () => { active = false; };
  }, [user.tenantId, user.lojaId, offset, appliedRange, refreshKey]);

  const applyRange = () => {
    setLoading(true);
    setOffset(0);
    setSales([]);
    setAppliedRange({ from: fromDate, to: toDate });
  };

  const voidSale = async (sale: SaleView) => {
    const confirmed = window.confirm(`Estornar a venda ${sale.id.slice(0, 8)} e devolver os itens ao stock? A venda original será mantida no histórico.`);
    if (!confirmed) return;
    const reason = window.prompt("Informe o motivo do estorno:");
    if (!reason?.trim()) return;
    setVoidingSale(sale.id);
    const { error } = await supabase.rpc("void_sale", { target_tenant: user.tenantId, target_sale: sale.id, void_reason: reason.trim() });
    setVoidingSale(null);
    if (error) {
      toast("Venda não estornada", { description: error.message.includes("already") ? "A venda já foi estornada." : "Verifique se sua conta tem permissão de gestão e tente novamente.", variant: "error" });
      return;
    }
    toast("Venda estornada", { description: "O histórico foi preservado e o stock foi devolvido aos lotes originais.", variant: "success" });
    setRefreshKey((value) => value + 1);
  };

  if (!user.lojaId) return <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900"><CircleAlert className="mt-0.5 shrink-0" size={18} /><p>Vincule uma loja para consultar o histórico de vendas.</p></div>;

  return <div className="space-y-6">
    <header><p className="text-sm font-semibold text-emerald-700">Operação · {user.lojaNome ?? "Loja"}</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Vendas</h1><p className="mt-2 text-sm text-slate-600">Consulte vendas, itens e pagamentos confirmados manualmente.</p></header>
    <section className="grid gap-3 rounded-3xl border border-slate-200 bg-white p-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <label className="text-sm font-semibold text-slate-700">De<input className="mt-2 block w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" onChange={(event) => setFromDate(event.target.value)} type="date" value={fromDate} /></label>
      <label className="text-sm font-semibold text-slate-700">Até<input className="mt-2 block w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" onChange={(event) => setToDate(event.target.value)} type="date" value={toDate} /></label>
      <button className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800" onClick={applyRange} type="button"><CalendarDays size={16} />Filtrar</button>
    </section>
    {error ? <p className="rounded-2xl bg-red-50 p-5 text-sm text-red-800">Não foi possível carregar as vendas desta loja. Verifique a ligação e tente novamente.</p> : loading ? <p className="py-8 text-center text-sm text-slate-500">Carregando vendas…</p> : sales.length === 0 ? <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-10 text-center"><ReceiptText aria-hidden="true" className="mx-auto text-slate-400" size={30} /><p className="mt-3 font-semibold text-slate-800">Nenhuma venda neste período</p><p className="mt-1 text-sm text-slate-500">As vendas confirmadas no PDV aparecerão aqui.</p></div> : <>
      <div className="space-y-3">{sales.map((sale) => <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white" key={sale.id}>
        <button aria-expanded={expanded === sale.id} className="grid w-full gap-3 p-4 text-left sm:grid-cols-[1fr_auto_auto] sm:items-center sm:p-5" onClick={() => setExpanded((current) => current === sale.id ? null : sale.id)} type="button">
          <span><span className="block font-bold text-slate-950">Venda {sale.id.slice(0, 8).toUpperCase()}{sale.status === "voided" ? " · ESTORNADA" : ""}</span><span className="mt-1 block text-xs text-slate-500">{new Intl.DateTimeFormat("pt-PT", { dateStyle: "medium", timeStyle: "short" }).format(new Date(sale.sold_at))} · {sale.items.length} linha(s)</span></span>
          <span className="text-sm font-bold text-emerald-800">{formatCurrency(sale.total_xof)}</span>
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600">{methodNames[sale.payment?.method ?? ""] ?? "Pagamento"}<ChevronDown className={`transition ${expanded === sale.id ? "rotate-180" : ""}`} size={15} /></span>
        </button>
        {expanded === sale.id && <div className="border-t border-slate-100 bg-slate-50 px-4 py-4 sm:px-5"><div className="divide-y divide-slate-200">{sale.items.map((item, index) => <div className="flex items-start justify-between gap-4 py-3 text-sm" key={`${sale.id}-${index}`}><span><span className="block font-semibold text-slate-800">{item.product_name_snapshot}</span><span className="text-xs text-slate-500">{item.quantity} × {formatCurrency(item.unit_price_xof)}{item.barcode_snapshot ? ` · ${item.barcode_snapshot}` : ""}{item.lot_code ? ` · lote ${item.lot_code}` : ""}</span></span><span className="font-semibold text-slate-800">{formatCurrency(item.line_total_xof)}</span></div>)}</div>
          {sale.payment && <div className="mt-3 flex flex-wrap justify-between gap-2 border-t border-slate-200 pt-3 text-xs text-slate-600"><span>Recebimento confirmado pelo vendedor · {methodNames[sale.payment.method] ?? sale.payment.method}</span>{sale.payment.method === "cash" && <span>Recebido {formatCurrency(sale.payment.cash_received_xof ?? sale.payment.amount_xof)} · troco {formatCurrency(sale.payment.change_xof ?? 0)}</span>}</div>}
          {sale.status === "voided" && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-900">Esta venda foi estornada; o registo original permanece no histórico.</p>}
          {sale.status === "completed" && ["owner", "admin", "manager"].includes(user.role ?? "") && <button className="mt-4 rounded-lg border border-red-300 px-3 py-2 text-xs font-semibold text-red-800 hover:bg-red-50 disabled:opacity-50" disabled={voidingSale === sale.id} onClick={() => void voidSale(sale)} type="button">{voidingSale === sale.id ? "Estornando…" : "Estornar venda"}</button>}
        </div>}
      </article>)}</div>
      {hasMore && <div className="text-center"><button className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50" disabled={loadingMore} onClick={() => { setLoadingMore(true); setOffset((current) => current + pageSize); }} type="button">{loadingMore ? "Carregando…" : "Carregar vendas anteriores"}</button></div>}
    </>}
  </div>;
}
