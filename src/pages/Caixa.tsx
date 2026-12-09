import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { CircleDollarSign, LockKeyhole, UnlockKeyhole } from "lucide-react";
import { useUser } from "../contexts/AuthContext";
import { useToast } from "../hooks/useToast";
import { supabase } from "../lib/supabase";
import { listPendingSales } from "../lib/offlineSales";

type CashSession = { id: string; opened_at: string; opened_by: string; opening_balance_xof: number; closed_at: string | null; counted_total_xof: number | null; notes: string | null };
type CloseResult = { expected_xof: number; counted_xof: number; variance_xof: number };
const input = "w-full rounded-xl border border-slate-300 px-4 py-3 text-sm";
const money = (amount: number) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "XOF", maximumFractionDigits: 0 }).format(amount);

export default function Caixa() {
  const user = useUser();
  const { toast } = useToast();
  const [current, setCurrent] = useState<CashSession | null>(null);
  const [history, setHistory] = useState<CashSession[]>([]);
  const [openingAmount, setOpeningAmount] = useState("0");
  const [countedAmount, setCountedAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [result, setResult] = useState<CloseResult | null>(null);
  const [pendingCashCount, setPendingCashCount] = useState<number | null>(null);
  const [loadedScope, setLoadedScope] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const scope = user.tenantId && user.lojaId ? `${user.tenantId}:${user.lojaId}` : null;
  const loading = Boolean(scope && loadedScope !== scope);

  const load = useCallback(async () => {
    if (!user.tenantId || !user.lojaId) return;
    const [sessionResult, pendingResult] = await Promise.all([
      supabase.from("cash_sessions").select("id,opened_at,opened_by,opening_balance_xof,closed_at,counted_total_xof,notes")
      .eq("tenant_id", user.tenantId).eq("store_id", user.lojaId).order("opened_at", { ascending: false }).limit(20),
      listPendingSales(scope!).catch(() => null),
    ]);
    if (sessionResult.error) toast("Caixa indisponível", { description: "Confira a ligação e as permissões da loja.", variant: "error" });
    setPendingCashCount(pendingResult === null ? null : pendingResult.filter((sale) => sale.payment_method === "cash").length);
    const rows = (sessionResult.data ?? []) as CashSession[];
    setCurrent(rows.find((row) => !row.closed_at) ?? null);
    setHistory(rows.filter((row) => Boolean(row.closed_at)));
    setLoadedScope(`${user.tenantId}:${user.lojaId}`);
  }, [user.tenantId, user.lojaId, scope, toast]);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load, reloadKey]);

  const open = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user.tenantId || !user.lojaId) return;
    setWorking(true);
    const { data, error } = await supabase.rpc("open_cash_session", { target_tenant: user.tenantId, target_store: user.lojaId, opening_amount: Number(openingAmount) });
    setWorking(false);
    if (error || !data) { toast("Caixa não aberto", { description: error?.message.includes("duplicate key") ? "Já existe uma sessão aberta nesta loja." : "Confira o valor inicial e tente novamente.", variant: "error" }); return; }
    toast("Caixa aberto", { description: `Fundo inicial: ${money(Number(openingAmount))}.`, variant: "success" });
    setReloadKey((value) => value + 1);
  };

  const close = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user.tenantId || !current) return;
    const pending = await listPendingSales(scope!).catch(() => null);
    if (pending === null || pending.some((sale) => sale.payment_method === "cash")) {
      setPendingCashCount(pending === null ? null : pending.filter((sale) => sale.payment_method === "cash").length);
      toast("Caixa não fechado", { description: pending === null ? "Não foi possível verificar a fila offline deste terminal." : "Sincronize ou resolva as vendas em dinheiro pendentes antes de fechar a sessão.", variant: "error" });
      return;
    }
    setPendingCashCount(0);
    setWorking(true);
    const { data, error } = await supabase.rpc("close_cash_session", { target_tenant: user.tenantId, target_session: current.id, counted_amount: Number(countedAmount), close_notes: notes.trim() || null });
    setWorking(false);
    if (error || !data) { toast("Caixa não fechado", { description: error?.message ?? "Confira a contagem e tente novamente.", variant: "error" }); return; }
    setResult(data as CloseResult);
    toast("Caixa fechado", { description: "A diferença entre o valor esperado e a contagem foi registrada.", variant: "success" });
    setReloadKey((value) => value + 1);
  };

  if (!user.lojaId) return <p className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">Vincule uma loja para gerir o caixa.</p>;
  if (!user.role || !["owner", "admin", "manager", "cashier"].includes(user.role)) return <p className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">Sua função não permite gerir sessões de caixa.</p>;

  return <div className="space-y-6">
    <header><p className="text-sm font-semibold text-emerald-700">Operação · {user.lojaNome ?? "Loja"}</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Abertura e fecho de caixa</h1><p className="mt-2 text-sm text-slate-600">Cada loja mantém uma sessão aberta. O fecho compara saldo inicial e recebimentos em dinheiro com a contagem informada.</p></header>
    {loading ? <p className="py-8 text-center text-sm text-slate-500">Consultando sessões…</p> : current ? <section className="rounded-3xl border border-emerald-200 bg-white p-5 sm:p-7">
      <div className="flex items-center gap-3"><UnlockKeyhole className="text-emerald-700" size={20} /><div><h2 className="font-bold text-slate-950">Caixa aberto</h2><p className="text-xs text-slate-500">Desde {new Date(current.opened_at).toLocaleString("pt-PT")}</p></div></div>
      <p className="mt-4 text-sm text-slate-600">Fundo inicial: <strong>{money(Number(current.opening_balance_xof))}</strong></p>
      {(current.opened_by === user.uid || ["owner", "admin", "manager"].includes(user.role ?? "")) ? <form className="mt-5 grid gap-4 sm:grid-cols-2" onSubmit={(event) => void close(event)}>
        {pendingCashCount !== 0 && <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-950 sm:col-span-2">{pendingCashCount === null ? "A fila offline deste terminal não pôde ser verificada." : `${pendingCashCount} venda(s) em dinheiro ainda estão na fila deste terminal.`} <Link className="font-semibold underline" to="/app/pdv">Abrir o PDV para sincronizar ou rever</Link>. O fecho fica bloqueado até a fila local estar resolvida.</p>}
        <label className="text-sm font-semibold text-slate-700">Dinheiro contado no fecho (XOF)<input className={`${input} mt-2`} min="0" onChange={(event) => setCountedAmount(event.target.value)} required step="1" type="number" value={countedAmount} /></label>
        <label className="text-sm font-semibold text-slate-700">Observação (opcional)<input className={`${input} mt-2`} maxLength={500} onChange={(event) => setNotes(event.target.value)} value={notes} /></label>
        <button className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50 sm:col-span-2 sm:justify-self-start" disabled={working || pendingCashCount !== 0} type="submit"><LockKeyhole size={16} />{working ? "Fechando…" : "Fechar e reconciliar caixa"}</button>
      </form> : <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">A sessão foi aberta por outra pessoa. Só quem abriu ou a gestão pode fechar.</p>}
    </section> : <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7">
      <div className="flex items-center gap-3"><CircleDollarSign className="text-emerald-700" size={20} /><h2 className="font-bold text-slate-950">Abrir nova sessão</h2></div>
      <form className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-end" onSubmit={(event) => void open(event)}><label className="text-sm font-semibold text-slate-700 sm:max-w-xs">Fundo inicial em dinheiro (XOF)<input className={`${input} mt-2`} min="0" onChange={(event) => setOpeningAmount(event.target.value)} required step="1" type="number" value={openingAmount} /></label><button className="rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white disabled:opacity-50" disabled={working} type="submit">{working ? "Abrindo…" : "Abrir caixa"}</button></form>
    </section>}
    {result && <section className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-3"><p className="text-sm text-slate-600">Esperado: <strong>{money(result.expected_xof)}</strong></p><p className="text-sm text-slate-600">Contado: <strong>{money(result.counted_xof)}</strong></p><p className="text-sm text-slate-600">Diferença: <strong className={result.variance_xof === 0 ? "text-emerald-700" : "text-amber-800"}>{money(result.variance_xof)}</strong></p></section>}
    <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7"><h2 className="font-bold text-slate-950">Sessões fechadas recentes</h2>{history.length ? <ul className="mt-3 divide-y divide-slate-100">{history.map((session) => <li className="flex flex-wrap justify-between gap-2 py-3 text-sm" key={session.id}><span>{new Date(session.opened_at).toLocaleString("pt-PT")} – {session.closed_at ? new Date(session.closed_at).toLocaleString("pt-PT") : "aberto"}</span><span>Fundo {money(Number(session.opening_balance_xof))} · contado {money(Number(session.counted_total_xof ?? 0))}</span>{session.notes && <span className="w-full text-xs text-slate-500">{session.notes}</span>}</li>)}</ul> : <p className="mt-3 text-sm text-slate-500">Ainda não há sessões fechadas.</p>}</section>
  </div>;
}
