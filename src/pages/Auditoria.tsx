import { useEffect, useState } from "react";
import { ChevronDown, CircleAlert, ScrollText } from "lucide-react";
import { useUser } from "../contexts/AuthContext";
import { supabase } from "../lib/supabase";

type AuditEntry = { id: number; tenant_id: string; actor_id: string | null; action: string; entity_type: string; entity_id: string | null; reason: string | null; before_data: unknown; after_data: unknown; occurred_at: string };
const batchSize = 50;
const actionLabels: Record<string, string> = {
  "pos.sale_completed": "Venda concluída",
  "inventory.stock_adjusted": "Estoque ajustado",
  "inventory.lot_received": "Lote recebido",
  "inventory.lot_adjusted": "Lote ajustado",
  "tenant.branding_updated": "Identidade visual alterada",
};

export default function Auditoria() {
  const user = useUser();
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    let active = true;
    if (!user.uid) return () => { active = false; };
    let query = supabase.from("audit_logs").select("id,tenant_id,actor_id,action,entity_type,entity_id,reason,before_data,after_data,occurred_at")
      .order("occurred_at", { ascending: false }).range(offset, offset + batchSize - 1);
    if (!user.isPlatformAdmin && user.tenantId) query = query.eq("tenant_id", user.tenantId);
    void query.then(({ data, error: queryError }) => {
      if (!active) return;
      if (queryError) {
        setError(true); setLoading(false); setLoadingMore(false); return;
      }
      const page = (data ?? []) as AuditEntry[];
      setHasMore(page.length === batchSize);
      setEntries((current) => offset === 0 ? page : [...current, ...page]);
      setError(false); setLoading(false); setLoadingMore(false);
    });
    return () => { active = false; };
  }, [user.uid, user.tenantId, user.isPlatformAdmin, offset]);

  const visible = entries.filter((entry) => `${entry.action} ${entry.entity_type} ${entry.entity_id ?? ""} ${entry.reason ?? ""}`.toLowerCase().includes(search.trim().toLowerCase()));
  if (!user.isPlatformAdmin && user.role !== "owner") return <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900"><CircleAlert size={18} /><p>O registo de auditoria está disponível ao administrador geral e ao proprietário da farmácia.</p></div>;

  return <div className="space-y-6">
    <header><p className="text-sm font-semibold text-emerald-700">Segurança · {user.isPlatformAdmin ? "Plataforma" : user.tenantName}</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Auditoria</h1><p className="mt-2 text-sm text-slate-600">Histórico de vendas, estoque, lotes e alterações visuais registadas no sistema.</p></header>
    <label className="block max-w-xl text-sm font-semibold text-slate-700">Pesquisar no histórico<input className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm" onChange={(event) => setSearch(event.target.value)} placeholder="Ação, tipo ou identificador" value={search} /></label>
    {loading ? <p className="py-8 text-center text-sm text-slate-500">Carregando registos…</p> : error ? <p className="rounded-2xl bg-red-50 p-5 text-sm text-red-800">Não foi possível consultar a auditoria. Confira o nível MFA e tente novamente.</p> : !visible.length ? <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-10 text-center"><ScrollText className="mx-auto text-slate-400" size={30} /><p className="mt-3 font-semibold text-slate-800">Nenhum registo encontrado</p><p className="mt-1 text-sm text-slate-500">Ações auditadas aparecerão nesta lista.</p></div> : <div className="space-y-3">{visible.map((entry) => <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white" key={entry.id}>
      <button aria-expanded={expanded === entry.id} className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left sm:p-5" onClick={() => setExpanded((current) => current === entry.id ? null : entry.id)} type="button"><span><span className="block font-bold text-slate-900">{actionLabels[entry.action] ?? entry.action}</span><span className="mt-1 block text-xs text-slate-500">{new Intl.DateTimeFormat("pt-PT", { dateStyle: "medium", timeStyle: "short" }).format(new Date(entry.occurred_at))} · {entry.entity_type}{entry.entity_id ? ` · ${entry.entity_id.slice(0, 12)}` : ""}</span></span><span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600">Ator {entry.actor_id?.slice(0, 8) ?? "sistema"}<ChevronDown className={`transition ${expanded === entry.id ? "rotate-180" : ""}`} size={15} /></span></button>
      {expanded === entry.id && <div className="grid gap-4 border-t border-slate-100 bg-slate-50 p-4 text-xs sm:grid-cols-2 sm:p-5"><div><p className="font-bold text-slate-700">Motivo</p><p className="mt-1 text-slate-600">{entry.reason ?? "—"}</p></div>{user.isPlatformAdmin && <div><p className="font-bold text-slate-700">Tenant</p><p className="mt-1 break-all font-mono text-slate-600">{entry.tenant_id}</p></div>}<div><p className="font-bold text-slate-700">Antes</p><pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-white p-3 text-slate-600">{JSON.stringify(entry.before_data, null, 2) ?? "—"}</pre></div><div><p className="font-bold text-slate-700">Depois</p><pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-white p-3 text-slate-600">{JSON.stringify(entry.after_data, null, 2) ?? "—"}</pre></div></div>}
    </article>)}</div>}
    {hasMore && !loading && !error && <div className="text-center"><button className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-700 disabled:opacity-50" disabled={loadingMore} onClick={() => { setLoadingMore(true); setOffset((current) => current + batchSize); }} type="button">{loadingMore ? "Carregando…" : "Ver registos anteriores"}</button></div>}
  </div>;
}
