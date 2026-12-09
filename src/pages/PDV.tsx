import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Barcode, CircleAlert, Package, Plus, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { useUser } from "../contexts/AuthContext";
import { useToast } from "../hooks/useToast";
import { supabase } from "../lib/supabase";
import { applyPendingToStock, listPendingSales, readCachedProducts, removePendingSale, saveCachedProducts, savePendingSale } from "../lib/offlineSales";
import type { CachedProduct, PendingSale } from "../lib/offlineSales";

type PaymentMethod = "cash" | "card" | "orange_money" | "mobile_money";
type Product = CachedProduct;
type CartItem = Product & { quantity: number };
const paymentMethods: { id: PaymentMethod; label: string; instruction: string }[] = [
  { id: "cash", label: "Dinheiro", instruction: "Receba o valor e confira o troco antes de confirmar." },
  { id: "card", label: "Cartão", instruction: "Passe o cartão na maquininha e confirme após a aprovação." },
  { id: "orange_money", label: "Orange Money", instruction: "Confira o recebimento no canal Orange Money." },
  { id: "mobile_money", label: "Mobile Money", instruction: "Confira o recebimento no canal Mobile Money." },
];
const formatCurrency = (value: number) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "XOF", maximumFractionDigits: 0 }).format(value);
const subscribeNetwork = (callback: () => void) => { window.addEventListener("online", callback); window.addEventListener("offline", callback); return () => { window.removeEventListener("online", callback); window.removeEventListener("offline", callback); }; };
const getNetworkState = () => navigator.onLine;

export default function PDV() {
  const user = useUser();
  const { toast } = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [barcode, setBarcode] = useState("");
  const [cashReceived, setCashReceived] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [manualConfirmed, setManualConfirmed] = useState(false);
  const [loadedScope, setLoadedScope] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [pendingSales, setPendingSales] = useState<PendingSale[]>([]);
  const online = useSyncExternalStore(subscribeNetwork, getNetworkState, () => true);
  const syncingRef = useRef(false);
  const [operationId, setOperationId] = useState(() => crypto.randomUUID());
  const [terminalId] = useState(() => {
    const key = "farmabis-terminal-id";
    const saved = localStorage.getItem(key);
    if (saved) return saved;
    const created = crypto.randomUUID();
    localStorage.setItem(key, created);
    return created;
  });
  const scope = user.tenantId && user.lojaId ? `${user.tenantId}:${user.lojaId}` : null;
  const loading = Boolean(scope && loadedScope !== scope);
  const total = useMemo(() => cart.reduce((sum, item) => sum + item.sale_price_xof * item.quantity, 0), [cart]);
  const received = Number(cashReceived) || 0;
  const selectedPayment = paymentMethods.find((method) => method.id === paymentMethod) ?? paymentMethods[0];

  useEffect(() => {
    let active = true;
    if (!user.tenantId || !user.lojaId || !scope) return () => { active = false; };
    const loadCatalog = async () => {
      const [cached, waiting] = await Promise.all([readCachedProducts(scope).catch(() => null), listPendingSales(scope).catch(() => [])]);
      if (!active) return;
      setPendingSales(waiting);
      if (cached) setProducts(applyPendingToStock(cached, waiting));
      if (!navigator.onLine) {
        setLoadError(!cached);
        setLoadedScope(scope);
        return;
      }
      const results = await Promise.all([
      supabase.from("products").select("id,name,sku,barcode,sale_price_xof")
        .eq("tenant_id", user.tenantId).eq("is_active", true).order("name"),
      supabase.from("inventory_balances").select("product_id,on_hand")
        .eq("tenant_id", user.tenantId).eq("store_id", user.lojaId),
      supabase.from("inventory_lot_balances").select("product_id,lot_id,on_hand")
        .eq("tenant_id", user.tenantId).eq("store_id", user.lojaId),
      supabase.from("product_lots").select("id,expiry_date")
        .eq("tenant_id", user.tenantId),
      ]);
      const [productResult, balanceResult, lotBalanceResult, lotResult] = results;
      if (!active) return;
      if (productResult.error || balanceResult.error || lotBalanceResult.error || lotResult.error) {
        if (cached) {
          setProducts(applyPendingToStock(cached, waiting));
          setLoadError(false);
        } else {
          setLoadError(true);
          setProducts([]);
        }
      } else {
        const stock = new Map((balanceResult.data ?? []).map((balance) => [balance.product_id, balance.on_hand]));
        const lotsById = new Map((lotResult.data ?? []).map((lot) => [lot.id, lot.expiry_date]));
        const batchStock = new Map<string, number>();
        const unexpiredBatchStock = new Map<string, number>();
        const today = new Date().toISOString().slice(0, 10);
        for (const balance of lotBalanceResult.data ?? []) {
          batchStock.set(balance.product_id, (batchStock.get(balance.product_id) ?? 0) + balance.on_hand);
          if ((lotsById.get(balance.lot_id) ?? "") >= today) {
            unexpiredBatchStock.set(balance.product_id, (unexpiredBatchStock.get(balance.product_id) ?? 0) + balance.on_hand);
          }
        }
        const fresh = (productResult.data ?? []).map((product) => {
          const totalStock = stock.get(product.id) ?? 0;
          const allBatchStock = batchStock.get(product.id) ?? 0;
          const validBatchStock = unexpiredBatchStock.get(product.id) ?? 0;
          return { ...product, on_hand: Math.max(0, totalStock - allBatchStock) + validBatchStock };
        }) as Product[];
        await saveCachedProducts(scope, fresh).catch(() => undefined);
        const latestPending = await listPendingSales(scope).catch(() => waiting);
        setPendingSales(latestPending);
        setProducts(applyPendingToStock(fresh, latestPending));
        setLoadError(false);
      }
      setLoadedScope(scope);
    };
    void loadCatalog().catch(() => { if (active) { setLoadError(true); setLoadedScope(scope); } });
    return () => { active = false; };
  }, [user.tenantId, user.lojaId, scope, reloadKey]);

  const syncPendingSales = useCallback(async () => {
    if (!navigator.onLine || !scope || !user.tenantId || syncingRef.current) return;
    syncingRef.current = true;
    let completed = false;
    try {
      const waiting = await listPendingSales(scope);
      for (const sale of waiting) {
        if (sale.state === "review") continue;
        if (sale.actor_id !== user.uid) {
          await savePendingSale({ ...sale, state: "review", issue: "Esta venda pertence a outro utilizador. Entre novamente com a conta do vendedor original neste terminal para sincronizar." });
          continue;
        }
        let response;
        try {
          response = await supabase.rpc("complete_sale_checked", {
            target_tenant: sale.tenant_id,
            target_store: sale.store_id,
            terminal_id: sale.terminal_id,
            operation_id: sale.operation_id,
            cart_items: sale.items,
            payment_method: sale.payment_method,
            cash_received_xof: sale.cash_received_xof,
            payment_confirmed: true,
          });
        } catch {
          break;
        }
        if (response.error || !response.data) {
          await savePendingSale({ ...sale, state: "review", issue: "O servidor recusou a venda por divergência de stock, preço ou acesso. Revise com a gestão antes de tentar novamente." });
        } else {
          await removePendingSale(sale.operation_id);
          completed = true;
        }
      }
      const latest = await listPendingSales(scope);
      setPendingSales(latest);
      if (completed) setReloadKey((current) => current + 1);
    } finally {
      syncingRef.current = false;
    }
  }, [scope, user.tenantId, user.uid]);

  useEffect(() => {
    const handleOnline = () => { void syncPendingSales(); };
    window.addEventListener("online", handleOnline);
    if (navigator.onLine) queueMicrotask(() => void syncPendingSales());
    return () => { window.removeEventListener("online", handleOnline); };
  }, [syncPendingSales]);

  const addProduct = (value: string) => {
    const code = value.trim().toLocaleLowerCase();
    if (!code) return;
    const product = products.find((item) => item.barcode?.toLocaleLowerCase() === code || item.sku?.toLocaleLowerCase() === code);
    if (!product) {
      toast("Produto não encontrado", { description: "Confira o código de barras no catálogo desta loja.", variant: "error" });
      return;
    }
    const quantity = cart.find((item) => item.id === product.id)?.quantity ?? 0;
    if (quantity >= product.on_hand) {
      toast("Estoque insuficiente", { description: `${product.name}: ${product.on_hand} unidade(s) disponíveis.`, variant: "error" });
      return;
    }
    setCart((current) => {
      const existing = current.find((item) => item.id === product.id);
      return existing
        ? current.map((item) => item.id === product.id ? { ...item, quantity: item.quantity + 1 } : item)
        : [...current, { ...product, quantity: 1 }];
    });
    setBarcode("");
    setOperationId(crypto.randomUUID());
  };

  const changeQuantity = (id: string, amount: number) => {
    setCart((current) => current.flatMap((item) => {
      if (item.id !== id) return [item];
      const quantity = item.quantity + amount;
      return quantity <= 0 ? [] : quantity <= item.on_hand ? [{ ...item, quantity }] : [item];
    }));
    setOperationId(crypto.randomUUID());
  };

  const clearCart = () => {
    setCart([]); setCashReceived(""); setManualConfirmed(false); setOperationId(crypto.randomUUID());
  };

  const queueConfirmedSale = async () => {
    if (!user.tenantId || !user.lojaId || !user.uid || !cart.length) return;
    const queued: PendingSale = {
      tenant_id: user.tenantId,
      store_id: user.lojaId,
      terminal_id: terminalId,
      operation_id: operationId,
      actor_id: user.uid,
      items: cart.map((item) => ({ product_id: item.id, quantity: item.quantity, unit_price_xof: item.sale_price_xof, product_name_snapshot: item.name })),
      payment_method: paymentMethod,
      cash_received_xof: paymentMethod === "cash" ? received : null,
      total_xof: total,
      created_at: new Date().toISOString(),
      state: "queued",
      issue: null,
    };
    await savePendingSale(queued);
    setPendingSales((current) => [...current, queued]);
    setProducts((current) => applyPendingToStock(current, [queued]));
    const savedTotal = total;
    clearCart();
    toast("Venda guardada neste terminal", { description: `${formatCurrency(savedTotal)} · será sincronizada quando a ligação voltar.`, variant: "success" });
  };

  const completeSale = async () => {
    if (!user.tenantId || !user.lojaId || !user.uid || !cart.length || saving) return;
    if (!manualConfirmed || (paymentMethod === "cash" && received < total)) return;
    setSaving(true);
    if (!navigator.onLine) {
      try { await queueConfirmedSale(); }
      catch { toast("Venda não guardada", { description: "O armazenamento offline deste navegador não está disponível.", variant: "error" }); }
      finally { setSaving(false); }
      return;
    }
    let result: { data: string | null; error: { message: string } | null };
    try {
      result = await supabase.rpc("complete_sale_checked", {
        target_tenant: user.tenantId,
        target_store: user.lojaId,
        terminal_id: terminalId,
        operation_id: operationId,
        cart_items: cart.map((item) => ({ product_id: item.id, quantity: item.quantity, unit_price_xof: item.sale_price_xof, product_name_snapshot: item.name })),
        payment_method: paymentMethod,
        cash_received_xof: paymentMethod === "cash" ? received : null,
        payment_confirmed: true,
      });
    } catch {
      try { await queueConfirmedSale(); }
      catch { toast("Venda não guardada", { description: "Não foi possível contactar o servidor nem guardar a fila local.", variant: "error" }); }
      setSaving(false);
      return;
    }
    setSaving(false);
    if (result.error || !result.data) {
      const detail = result.error?.message ?? "Confirme sua sessão e tente novamente.";
      if (!navigator.onLine || /network|fetch|timeout|connection/i.test(detail)) {
        try { await queueConfirmedSale(); }
        catch { toast("Venda não guardada", { description: "Não foi possível contactar o servidor nem guardar a fila local.", variant: "error" }); }
        return;
      }
      toast("Venda não concluída", { description: detail.includes("Insufficient stock") ? "O estoque mudou. Atualize o catálogo e confira o carrinho." : detail, variant: "error" });
      return;
    }
    clearCart();
    setReloadKey((current) => current + 1);
    toast("Venda registrada", { description: `Venda ${result.data.slice(0, 8)} · ${formatCurrency(total)} · pagamento confirmado manualmente.`, variant: "success" });
  };

  const retryPendingSale = async (sale: PendingSale) => {
    await savePendingSale({ ...sale, state: "queued", issue: null });
    setPendingSales((current) => current.map((item) => item.operation_id === sale.operation_id ? { ...item, state: "queued", issue: null } : item));
    await syncPendingSales();
  };

  const canConfirm = manualConfirmed && cart.length > 0 && (paymentMethod !== "cash" || received >= total) && !saving;

  if (!user.lojaId) return <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900"><CircleAlert aria-hidden="true" className="mt-0.5 shrink-0" size={18} /><p>Vincule uma loja à sua conta antes de acessar o PDV.</p></div>;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header><p className="text-sm font-semibold text-emerald-700">Ponto de venda · {user.lojaNome ?? "Loja"}</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Caixa</h1><p className="mt-2 text-sm text-slate-600">Produtos, preço e saldo vêm do catálogo desta loja. O recebimento é conferido fora do sistema.</p></header>

      <section aria-live="polite" className={`flex flex-col gap-2 rounded-2xl border p-4 text-sm sm:flex-row sm:items-center sm:justify-between ${online ? "border-emerald-200 bg-emerald-50 text-emerald-950" : "border-amber-200 bg-amber-50 text-amber-950"}`}><span className="font-semibold">{online ? "Ligação ativa" : "Sem ligação · modo offline"}</span><span>{pendingSales.length ? `${pendingSales.length} venda(s) aguardando sincronização · ${formatCurrency(pendingSales.reduce((sum, sale) => sum + sale.total_xof, 0))}` : "Nenhuma venda pendente neste terminal."}</span>{online && pendingSales.some((sale) => sale.state === "queued") && <button className="self-start font-bold underline sm:self-auto" onClick={() => void syncPendingSales()} type="button">Sincronizar agora</button>}</section>
      {pendingSales.length > 0 && <section className="rounded-2xl border border-slate-200 bg-white p-4"><h2 className="font-bold text-slate-950">Fila local deste terminal</h2><ul className="mt-2 divide-y divide-slate-100">{pendingSales.map((sale) => <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between" key={sale.operation_id}><div><p className="text-sm font-semibold">{sale.state === "review" ? "Revisão necessária" : "Aguardando envio"} · {formatCurrency(sale.total_xof)}</p><p className="text-xs text-slate-500">{new Date(sale.created_at).toLocaleString("pt-PT")} · operador {sale.actor_id === user.uid ? "esta conta" : "outra conta"}</p>{sale.issue && <p className="mt-1 max-w-2xl text-xs text-amber-800">{sale.issue}</p>}</div>{online && sale.state === "review" && sale.actor_id === user.uid && <button className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700" onClick={() => void retryPendingSale(sale)} type="button">Tentar sincronizar novamente</button>}</li>)}</ul><p className="mt-2 text-xs leading-5 text-slate-500">Não limpe os dados do navegador enquanto houver vendas pendentes. Uma venda em revisão não é apagada nem contabilizada como concluída.</p></section>}

      <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7">
        <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="barcode">Código de barras ou código do produto</label>
        <div className="flex flex-col gap-3 sm:flex-row"><div className="relative flex-1"><Barcode aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={19} /><input autoFocus className="w-full rounded-xl border border-slate-300 py-3 pl-12 pr-4 text-sm outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10" id="barcode" onChange={(event) => setBarcode(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") addProduct(barcode); }} placeholder="Digite ou escaneie um código" value={barcode} /></div><button className="rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50" disabled={loading || !barcode.trim()} onClick={() => addProduct(barcode)} type="button">Adicionar</button></div>
        {loading ? <p className="mt-4 text-sm text-slate-500">Carregando produtos e estoque…</p> : loadError ? <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">Não foi possível carregar o catálogo desta loja. Conecte-se para carregar os dados iniciais.</p> : <><p className="mt-3 text-xs text-slate-500">{online ? "Catálogo atualizado e guardado neste dispositivo para continuidade offline." : "Catálogo guardado neste dispositivo; estoque pode ter divergências até sincronizar."}</p><div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{products.filter((product) => product.on_hand > 0).slice(0, 9).map((product) => <button className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 text-left hover:border-emerald-700 hover:bg-emerald-50" key={product.id} onClick={() => addProduct(product.barcode ?? product.sku ?? "")} type="button"><span className="min-w-0"><span className="block truncate text-sm font-semibold text-slate-900">{product.name}</span><span className="mt-1 block text-xs text-slate-500">{product.barcode ?? product.sku} · {product.on_hand} disponível(is)</span></span><span className="shrink-0 text-sm font-bold text-emerald-800">{formatCurrency(product.sale_price_xof)} <Plus className="inline" size={14} /></span></button>)}</div></>}
      </section>

      <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7"><div className="flex items-center justify-between gap-3"><h2 className="text-lg font-bold text-slate-950">Itens da venda</h2><button className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-slate-500 hover:bg-slate-100 disabled:opacity-40" disabled={!cart.length || saving} onClick={clearCart} type="button"><Trash2 aria-hidden="true" size={15} /> Limpar</button></div>
        {!cart.length ? <div className="py-10 text-center"><span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500"><Package aria-hidden="true" size={21} /></span><p className="mt-4 text-sm font-semibold text-slate-700">Carrinho vazio</p><p className="mt-1 text-xs text-slate-500">Escaneie o código ou selecione um produto com estoque.</p></div> : <div className="mt-5 divide-y divide-slate-100">{cart.map((item) => <div className="flex items-center justify-between gap-4 py-4" key={item.id}><div><p className="font-semibold text-slate-900">{item.name}</p><p className="mt-1 text-xs text-slate-500">{item.quantity} × {formatCurrency(item.sale_price_xof)} · código {item.barcode ?? item.sku}</p></div><div className="flex items-center gap-3"><button aria-label={`Remover unidade de ${item.name}`} className="grid size-8 place-items-center rounded-lg border border-slate-200 font-bold" disabled={saving} onClick={() => changeQuantity(item.id, -1)} type="button">−</button><span className="min-w-5 text-center font-semibold">{item.quantity}</span><button aria-label={`Adicionar unidade de ${item.name}`} className="grid size-8 place-items-center rounded-lg border border-slate-200 font-bold" disabled={saving || item.quantity >= item.on_hand} onClick={() => changeQuantity(item.id, 1)} type="button">+</button><p className="min-w-24 text-right font-bold text-slate-900">{formatCurrency(item.sale_price_xof * item.quantity)}</p></div></div>)}</div>}
        <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-5"><span className="font-semibold text-slate-600">Total</span><span className="text-2xl font-extrabold text-slate-950">{formatCurrency(total)}</span></div>
      </section>

      {total > 0 && <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7"><h2 className="text-lg font-bold text-slate-950">Forma de pagamento</h2><p className="mt-2 text-sm leading-6 text-slate-600">O Farmabis não processa o pagamento. O vendedor confere o recebimento no canal escolhido e confirma manualmente.</p><fieldset className="mt-5"><legend className="mb-3 text-sm font-semibold text-slate-700">Selecione o método</legend><div className="grid gap-3 sm:grid-cols-2">{paymentMethods.map((method) => <label className={`cursor-pointer rounded-2xl border p-4 transition ${paymentMethod === method.id ? "border-emerald-700 bg-emerald-50 ring-2 ring-emerald-700/10" : "border-slate-200 hover:border-slate-300"}`} key={method.id}><span className="flex items-center gap-3"><input checked={paymentMethod === method.id} className="accent-emerald-700" name="payment-method" onChange={() => { setPaymentMethod(method.id); setCashReceived(""); setManualConfirmed(false); setOperationId(crypto.randomUUID()); }} type="radio" /><span className="text-sm font-bold text-slate-900">{method.label}</span></span><span className="mt-2 block pl-6 text-xs leading-5 text-slate-600">{method.instruction}</span></label>)}</div></fieldset>
        <div className="mt-5 rounded-2xl bg-slate-50 p-4"><p className="text-sm font-semibold text-slate-900">Valor a receber: {formatCurrency(total)}</p>{paymentMethod === "cash" && <><label className="mb-2 mt-4 block text-sm font-semibold text-slate-700" htmlFor="cash">Valor recebido (XOF)</label><input className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10 sm:max-w-xs" id="cash" min={total} onChange={(event) => { setCashReceived(event.target.value); setOperationId(crypto.randomUUID()); }} step="1" type="number" value={cashReceived} /><p className="mt-3 text-sm text-slate-600">Troco: <strong className="text-slate-900">{formatCurrency(Math.max(0, received - total))}</strong></p><p className="mt-2 text-xs text-slate-600">Pagamento em dinheiro exige uma sessão aberta nesta loja. <Link className="font-semibold text-emerald-800 underline" to="/app/caixa">Abrir ou consultar o caixa</Link></p></>}<p className="mt-3 text-sm leading-6 text-slate-600">{selectedPayment.instruction}</p></div>
        <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950"><input checked={manualConfirmed} className="mt-1 accent-emerald-700" onChange={(event) => setManualConfirmed(event.target.checked)} type="checkbox" /><span>Conferi o recebimento fora do sistema e confirmo manualmente.</span></label><button className="mt-5 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50" disabled={!canConfirm} onClick={() => void completeSale()} type="button">{saving ? "Registrando venda…" : "Confirmar recebimento e registrar venda"}</button>
      </section>}
    </div>
  );
}
