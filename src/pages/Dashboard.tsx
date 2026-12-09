import { useEffect, useState } from "react";
import { AlertTriangle, ArrowRight, Boxes, CircleDollarSign, ClipboardList, ShoppingCart, Store } from "lucide-react";
import { Link } from "react-router-dom";
import { useUser } from "../contexts/AuthContext";
import { supabase } from "../lib/supabase";

const shortcuts = [
  { title: "Gerenciar lojas", text: "Consulte as unidades da sua operação.", href: "/app/loja", icon: Store },
  { title: "Cadastrar produto", text: "Acesse o formulário de produtos.", href: "/app/produtos", icon: Boxes },
  { title: "Abrir PDV", text: "Registre uma venda e confirme o pagamento.", href: "/app/pdv", icon: ClipboardList },
];
type Summary = { sales_count: number; gross_total_xof: number; product_count: number; low_stock_count: number };
const currency = (value: number) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "XOF", maximumFractionDigits: 0 }).format(Number(value) || 0);

export default function Dashboard() {
  const user = useUser();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState(false);
  const [loadedScope, setLoadedScope] = useState<string | null>(null);
  const scope = user.tenantId && user.lojaId ? `${user.tenantId}:${user.lojaId}` : null;

  useEffect(() => {
    let active = true;
    if (!user.tenantId || !user.lojaId || !scope) return () => { active = false; };
    void supabase.rpc("get_dashboard_summary", { target_tenant: user.tenantId, target_store: user.lojaId }).then(({ data, error: requestError }) => {
      if (!active) return;
      setSummary(requestError ? null : data as Summary);
      setError(Boolean(requestError));
      setLoadedScope(scope);
    });
    return () => { active = false; };
  }, [user.tenantId, user.lojaId, scope]);
  const loading = Boolean(scope && scope !== loadedScope);

  return <div className="space-y-8">
    <header><p className="text-sm font-semibold text-emerald-700">Painel da operação</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Olá{user.displayName ? `, ${user.displayName}` : ""}</h1><p className="mt-2 text-slate-600">{user.lojaNome ?? "Sua farmácia"} · perfil <span className="font-semibold capitalize">{user.role}</span></p></header>
    {loading ? <p className="text-sm text-slate-500">Carregando indicadores da loja…</p> : error && loadedScope === scope ? <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Os indicadores não puderam ser carregados. Verifique a loja vinculada e tente novamente.</p> : summary && loadedScope === scope && <section aria-label="Indicadores desta loja" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Vendas concluídas</p><p className="mt-2 text-2xl font-extrabold">{summary.sales_count.toLocaleString("pt-PT")}</p></article>
      <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total vendido</p><p className="mt-2 text-2xl font-extrabold text-emerald-800">{currency(summary.gross_total_xof)}</p></article>
      <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Produtos ativos</p><p className="mt-2 text-2xl font-extrabold">{summary.product_count.toLocaleString("pt-PT")}</p></article>
      <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500"><AlertTriangle size={14} />Stock baixo</p><p className="mt-2 text-2xl font-extrabold">{summary.low_stock_count.toLocaleString("pt-PT")}</p></article>
    </section>}
    <section aria-label="Atalhos" className="grid gap-4 md:grid-cols-3">{shortcuts.map(({ title, text, href, icon: Icon }) => <Link className="group rounded-3xl border border-slate-200 bg-white p-6 transition hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-lg" key={href} to={href}><span className="flex size-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-800"><Icon aria-hidden="true" size={21} /></span><h2 className="mt-5 flex items-center justify-between font-bold text-slate-950">{title}<ArrowRight aria-hidden="true" className="text-emerald-700 transition group-hover:translate-x-1" size={17} /></h2><p className="mt-2 text-sm leading-6 text-slate-600">{text}</p></Link>)}</section>
    <section className="rounded-3xl border border-dashed border-slate-300 bg-white p-7"><h2 className="text-lg font-bold text-slate-950">Acesso rápido</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Use os fluxos da loja para acompanhar o dinheiro recebido, reconciliar o caixa e registrar compras.</p><div className="mt-4 flex flex-wrap gap-2"><Link className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700" to="/app/caixa"><CircleDollarSign size={15} />Caixa</Link>{user.role && ["owner", "admin", "manager"].includes(user.role) && <><Link className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700" to="/app/compras"><ShoppingCart size={15} />Receber compras</Link><Link className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700" to="/app/relatorios">Relatórios</Link></>}</div></section>
  </div>;
}
