import { useEffect, useState } from "react";
import { AlertTriangle, BarChart3, CalendarDays, CircleAlert, Download, Package, Printer, TrendingUp } from "lucide-react";
import { useUser } from "../contexts/AuthContext";
import { supabase } from "../lib/supabase";

type PaymentSummary = { method: string; count: number; total_xof: number };
type ProductSummary = { name: string; quantity: number; total_xof: number };
type LowStock = { product_id: string; name: string; barcode: string | null; on_hand: number };
type ExpiringLot = { product: string; lot_code: string; expiry_date: string; on_hand: number };
type Report = { sales_count: number; gross_total_xof: number; average_sale_xof: number; gross_margin_xof: number; uncosted_units: number; payments: PaymentSummary[]; top_products: ProductSummary[]; low_stock: LowStock[]; expiring_lots: ExpiringLot[] };
const methods: Record<string, string> = { cash: "Dinheiro", card: "Cartão", orange_money: "Orange Money", mobile_money: "Mobile Money" };
const money = (value: number) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "XOF", maximumFractionDigits: 0 }).format(Number(value) || 0);
const today = () => new Date().toISOString().slice(0, 10);
const monthStart = () => { const d = new Date(); d.setUTCDate(1); return d.toISOString().slice(0, 10); };
const csvCell = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;

export default function Relatorios() {
  const user = useUser();
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [requestKey, setRequestKey] = useState(0);

  useEffect(() => {
    let active = true;
    if (!user.tenantId || !user.lojaId) return () => { active = false; };
    void supabase.rpc("get_store_report", { target_tenant: user.tenantId, target_store: user.lojaId, period_start: from, period_end: to })
      .then(({ data, error: resultError }) => {
        if (!active) return;
        setError(Boolean(resultError));
        setReport(resultError ? null : data as Report);
        setLoading(false);
      });
    return () => { active = false; };
  }, [user.tenantId, user.lojaId, from, to, requestKey]);

  const refresh = () => { setLoading(true); setRequestKey((current) => current + 1); };
  const downloadCsv = () => {
    if (!report) return;
    const rows: Array<Array<string | number>> = [["Secção", "Indicador", "Quantidade", "Valor XOF"]];
    rows.push(["Resumo", "Vendas concluídas", report.sales_count, ""], ["Resumo", "Total vendido", "", report.gross_total_xof], ["Resumo", "Média por venda", "", report.average_sale_xof], ["Resumo", "Margem bruta rastreável", "", report.gross_margin_xof], ["Resumo", "Unidades sem custo rastreável", report.uncosted_units, ""]);
    for (const item of report.payments) rows.push(["Pagamento", methods[item.method] ?? item.method, item.count, item.total_xof]);
    for (const item of report.top_products) rows.push(["Produto mais vendido", item.name, item.quantity, item.total_xof]);
    for (const item of report.low_stock) rows.push(["Stock baixo", item.name, item.on_hand, item.barcode ?? ""]);
    for (const item of report.expiring_lots) rows.push(["Validade", `${item.product} · ${item.lot_code} · ${item.expiry_date}`, item.on_hand, ""]);
    const contents = `\uFEFF${rows.map((row) => row.map(csvCell).join(";")).join("\r\n")}`;
    const url = URL.createObjectURL(new Blob([contents], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = `farmabis-relatorio-${from}-${to}.csv`; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  if (!user.lojaId) return <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900"><CircleAlert size={18} /><p>Vincule uma loja para consultar os relatórios.</p></div>;

  return <div className="space-y-6">
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-sm font-semibold text-emerald-700">Análise · {user.lojaNome ?? "Loja"}</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Relatórios</h1><p className="mt-2 text-sm text-slate-600">Vendas, métodos de pagamento, margem e alertas de estoque da loja.</p></div><div className="flex flex-wrap gap-2 print:hidden"><button className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700" disabled={!report || loading} onClick={downloadCsv} type="button"><Download size={16} />Baixar CSV</button><button className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700" disabled={!report || loading} onClick={() => window.print()} type="button"><Printer size={16} />Imprimir / PDF</button></div></header>
    <section className="grid gap-3 rounded-3xl border border-slate-200 bg-white p-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <label className="text-sm font-semibold text-slate-700">De<input className="mt-2 block w-full rounded-xl border border-slate-300 px-3 py-2.5" max={to} onChange={(event) => { setLoading(true); setFrom(event.target.value); }} type="date" value={from} /></label>
      <label className="text-sm font-semibold text-slate-700">Até<input className="mt-2 block w-full rounded-xl border border-slate-300 px-3 py-2.5" min={from} max={today()} onChange={(event) => { setLoading(true); setTo(event.target.value); }} type="date" value={to} /></label>
      <button className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white" onClick={refresh} type="button"><CalendarDays size={16} />Atualizar</button>
    </section>
    {loading ? <p className="py-8 text-center text-sm text-slate-500">Calculando relatório…</p> : error || !report ? <p className="rounded-2xl bg-red-50 p-5 text-sm text-red-800">Não foi possível calcular o relatório. Confira o período e a permissão da sua conta.</p> : <>
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <article className="rounded-2xl border border-slate-200 bg-white p-5"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Vendas concluídas</span><p className="mt-2 text-2xl font-extrabold text-slate-950">{Number(report.sales_count).toLocaleString("pt-PT")}</p></article>
        <article className="rounded-2xl border border-slate-200 bg-white p-5"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total vendido</span><p className="mt-2 text-2xl font-extrabold text-emerald-800">{money(report.gross_total_xof)}</p></article>
        <article className="rounded-2xl border border-slate-200 bg-white p-5"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Média por venda</span><p className="mt-2 text-2xl font-extrabold text-slate-950">{money(report.average_sale_xof)}</p></article>
        <article className="rounded-2xl border border-slate-200 bg-white p-5"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Margem bruta rastreável</span><p className="mt-2 text-2xl font-extrabold text-slate-950">{money(report.gross_margin_xof)}</p><p className="mt-1 text-xs text-slate-500">{report.uncosted_units} unidade(s) sem custo de lote não entram no cálculo.</p></article>
      </section>
      <section className="grid gap-5 lg:grid-cols-2">
        <article className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6"><h2 className="flex items-center gap-2 font-bold text-slate-950"><TrendingUp size={18} />Pagamentos</h2>{report.payments.length ? <div className="mt-4 space-y-4">{report.payments.map((payment) => { const share = Number(report.gross_total_xof) ? (Number(payment.total_xof) / Number(report.gross_total_xof)) * 100 : 0; return <div key={payment.method}><div className="flex justify-between gap-3 text-sm"><span className="font-semibold text-slate-700">{methods[payment.method] ?? payment.method} · {payment.count} venda(s)</span><span className="font-bold text-slate-900">{money(payment.total_xof)}</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-600" style={{ width: `${Math.min(100, share)}%` }} /></div></div>; })}</div> : <p className="mt-5 text-sm text-slate-500">Sem pagamentos neste período.</p>}</article>
        <article className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6"><h2 className="flex items-center gap-2 font-bold text-slate-950"><BarChart3 size={18} />Produtos mais vendidos</h2>{report.top_products.length ? <div className="mt-4 divide-y divide-slate-100">{report.top_products.map((product) => <div className="flex justify-between gap-3 py-3 text-sm" key={product.name}><span><span className="block font-semibold text-slate-800">{product.name}</span><span className="text-xs text-slate-500">{product.quantity} unidade(s)</span></span><span className="font-bold text-slate-800">{money(product.total_xof)}</span></div>)}</div> : <p className="mt-5 text-sm text-slate-500">Sem produtos vendidos neste período.</p>}</article>
      </section>
      <section className="grid gap-5 lg:grid-cols-2">
        <article className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6"><h2 className="flex items-center gap-2 font-bold text-slate-950"><Package size={18} />Estoque baixo · até 5 unidades</h2>{report.low_stock.length ? <ul className="mt-4 divide-y divide-slate-100">{report.low_stock.map((item) => <li className="flex justify-between gap-3 py-3 text-sm" key={item.product_id}><span className="font-semibold text-slate-800">{item.name}<span className="mt-1 block font-mono text-xs font-normal text-slate-500">{item.barcode ?? "Sem código"}</span></span><span className="self-center font-bold text-amber-800">{item.on_hand} un.</span></li>)}</ul> : <p className="mt-5 text-sm text-slate-500">Nenhum produto abaixo do limite.</p>}</article>
        <article className="rounded-3xl border border-amber-200 bg-amber-50 p-5 sm:p-6"><h2 className="flex items-center gap-2 font-bold text-amber-950"><AlertTriangle size={18} />Lotes vencidos ou a vencer em 30 dias</h2>{report.expiring_lots.length ? <ul className="mt-4 divide-y divide-amber-200">{report.expiring_lots.map((lot) => <li className="flex justify-between gap-3 py-3 text-sm" key={`${lot.lot_code}-${lot.product}`}><span><span className="block font-semibold text-amber-950">{lot.product}</span><span className="text-xs text-amber-800">Lote {lot.lot_code} · validade {new Date(`${lot.expiry_date}T00:00:00`).toLocaleDateString("pt-PT")}</span></span><span className="self-center font-bold text-amber-950">{lot.on_hand} un.</span></li>)}</ul> : <p className="mt-5 text-sm text-amber-900">Nenhum lote precisa de atenção.</p>}</article>
      </section>
    </>}
  </div>;
}
