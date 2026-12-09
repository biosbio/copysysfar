import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Plus, ShoppingCart, Truck } from "lucide-react";
import { useUser } from "../contexts/AuthContext";
import { useToast } from "../hooks/useToast";
import { supabase } from "../lib/supabase";

type Supplier = { id: string; name: string; phone: string | null; email: string | null };
type Product = { id: string; name: string };
type ReceiptLine = { key: string; product_id: string; lot_code: string; expiry_date: string; quantity: string; unit_cost_xof: string };
type Purchase = { id: string; status: string; created_at: string; supplier_id: string };
const field = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10";
const newLine = (): ReceiptLine => ({ key: crypto.randomUUID(), product_id: "", lot_code: "", expiry_date: "", quantity: "1", unit_cost_xof: "0" });

export default function Compras() {
  const user = useUser();
  const { toast } = useToast();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [supplierId, setSupplierId] = useState("");
  const [newSupplierName, setNewSupplierName] = useState("");
  const [newSupplierPhone, setNewSupplierPhone] = useState("");
  const [lines, setLines] = useState<ReceiptLine[]>([newLine()]);
  const [loading, setLoading] = useState(true);
  const [savingSupplier, setSavingSupplier] = useState(false);
  const [receiving, setReceiving] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const load = useCallback(async () => {
    if (!user.tenantId || !user.lojaId) return;
    const [supplierResult, productResult, purchaseResult] = await Promise.all([
      supabase.from("suppliers").select("id,name,phone,email").eq("tenant_id", user.tenantId).eq("is_active", true).order("name"),
      supabase.from("products").select("id,name").eq("tenant_id", user.tenantId).eq("is_active", true).order("name"),
      supabase.from("purchase_orders").select("id,status,created_at,supplier_id").eq("tenant_id", user.tenantId).eq("store_id", user.lojaId).order("created_at", { ascending: false }).limit(10),
    ]);
    setSuppliers(supplierResult.data ?? []);
    setProducts(productResult.data ?? []);
    setPurchases(purchaseResult.data ?? []);
    if (supplierResult.error || productResult.error || purchaseResult.error) toast("Dados de compras incompletos", { description: "Confira a ligação e as permissões da loja.", variant: "error" });
    setSupplierId((current) => current || supplierResult.data?.[0]?.id || "");
    setLoading(false);
  }, [user.tenantId, user.lojaId, toast]);

  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load, refreshKey]);

  const createSupplier = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user.tenantId) return;
    setSavingSupplier(true);
    const { data, error } = await supabase.from("suppliers").insert({ tenant_id: user.tenantId, name: newSupplierName.trim(), phone: newSupplierPhone.trim() || null }).select("id,name,phone,email").single();
    setSavingSupplier(false);
    if (error || !data) { toast("Fornecedor não cadastrado", { description: "Confira o nome e a permissão da sua conta.", variant: "error" }); return; }
    setSuppliers((current) => [...current, data].sort((a, b) => a.name.localeCompare(b.name)));
    setSupplierId(data.id); setNewSupplierName(""); setNewSupplierPhone("");
    toast("Fornecedor cadastrado", { description: data.name, variant: "success" });
  };

  const receive = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user.tenantId || !user.lojaId || !supplierId || lines.some((line) => !line.product_id || !line.lot_code.trim() || !line.expiry_date || Number(line.quantity) < 1 || Number(line.unit_cost_xof) < 0)) return;
    setReceiving(true);
    const { data, error } = await supabase.rpc("receive_purchase_order", {
      target_tenant: user.tenantId,
      target_store: user.lojaId,
      target_supplier: supplierId,
      order_items: lines.map((line) => ({ product_id: line.product_id, lot_code: line.lot_code.trim(), expiry_date: line.expiry_date, quantity: Number(line.quantity), unit_cost_xof: Number(line.unit_cost_xof) })),
    });
    setReceiving(false);
    if (error || !data) { toast("Compra não recebida", { description: error?.message.includes("Expiry date") ? "Use uma validade igual ou posterior a hoje." : "Confira os lotes, quantidades e custos e tente novamente.", variant: "error" }); return; }
    setLines([newLine()]);
    toast("Compra recebida", { description: "O pedido, os lotes, o stock e a auditoria foram gravados juntos.", variant: "success" });
    setRefreshKey((current) => current + 1);
  };

  if (!user.lojaId) return <p className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">Vincule uma loja para registrar compras.</p>;
  if (!user.role || !["owner", "admin", "manager"].includes(user.role)) return <p className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">Apenas owner, administrador ou gerente pode gerir compras.</p>;

  return <div className="space-y-6">
    <header><p className="text-sm font-semibold text-emerald-700">Operação · {user.lojaNome ?? "Loja"}</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Compras e fornecedores</h1><p className="mt-2 text-sm text-slate-600">Registre fornecedores e receba produtos com lote, validade e custo de compra.</p></header>
    <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7">
      <div className="flex items-center gap-3"><Truck className="text-emerald-800" size={20} /><h2 className="text-lg font-bold">Novo fornecedor</h2></div>
      <form className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(event) => void createSupplier(event)}>
        <label className="text-xs font-semibold text-slate-600">Nome do fornecedor<input className={`${field} mt-1`} maxLength={160} onChange={(event) => setNewSupplierName(event.target.value)} required value={newSupplierName} /></label>
        <label className="text-xs font-semibold text-slate-600">Telefone (opcional)<input className={`${field} mt-1`} maxLength={40} onChange={(event) => setNewSupplierPhone(event.target.value)} value={newSupplierPhone} /></label>
        <button className="self-end rounded-xl border border-emerald-700 px-4 py-2.5 text-sm font-bold text-emerald-800 disabled:opacity-50" disabled={savingSupplier} type="submit">{savingSupplier ? "Salvando…" : "Cadastrar fornecedor"}</button>
      </form>
      {suppliers.length > 0 && <p className="mt-3 text-xs text-slate-500">{suppliers.length} fornecedor(es) ativo(s) nesta farmácia.</p>}
    </section>
    <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7">
      <div className="flex items-center gap-3"><ShoppingCart className="text-emerald-800" size={20} /><h2 className="text-lg font-bold">Receber compra</h2></div>
      <form className="mt-5 space-y-4" onSubmit={(event) => void receive(event)}>
        <label className="block max-w-xl text-sm font-semibold text-slate-700">Fornecedor<select className={`${field} mt-2`} onChange={(event) => setSupplierId(event.target.value)} required value={supplierId}><option value="">Selecione</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></label>
        {lines.map((line, index) => <fieldset className="grid gap-3 rounded-2xl border border-slate-200 p-4 md:grid-cols-6" key={line.key}><legend className="px-2 text-sm font-semibold text-slate-700">Item {index + 1}</legend>
          <label className="text-xs font-semibold text-slate-600 md:col-span-2">Produto<select className={`${field} mt-1`} onChange={(event) => setLines((current) => current.map((item) => item.key === line.key ? { ...item, product_id: event.target.value } : item))} required value={line.product_id}><option value="">Selecione</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select></label>
          <label className="text-xs font-semibold text-slate-600">Lote<input className={`${field} mt-1`} maxLength={80} onChange={(event) => setLines((current) => current.map((item) => item.key === line.key ? { ...item, lot_code: event.target.value } : item))} required value={line.lot_code} /></label>
          <label className="text-xs font-semibold text-slate-600">Validade<input className={`${field} mt-1`} min={new Date().toISOString().slice(0, 10)} onChange={(event) => setLines((current) => current.map((item) => item.key === line.key ? { ...item, expiry_date: event.target.value } : item))} required type="date" value={line.expiry_date} /></label>
          <label className="text-xs font-semibold text-slate-600">Quantidade<input className={`${field} mt-1`} min="1" onChange={(event) => setLines((current) => current.map((item) => item.key === line.key ? { ...item, quantity: event.target.value } : item))} required step="1" type="number" value={line.quantity} /></label>
          <label className="text-xs font-semibold text-slate-600">Custo unitário XOF<input className={`${field} mt-1`} min="0" onChange={(event) => setLines((current) => current.map((item) => item.key === line.key ? { ...item, unit_cost_xof: event.target.value } : item))} required step="1" type="number" value={line.unit_cost_xof} /></label>
          {lines.length > 1 && <button className="text-left text-xs font-semibold text-red-700 underline md:col-span-6" onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))} type="button">Remover item</button>}
        </fieldset>)}
        <div className="flex flex-wrap gap-3"><button className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700" onClick={() => setLines((current) => [...current, newLine()])} type="button"><Plus size={16} />Adicionar item</button><button className="rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50" disabled={receiving || loading || suppliers.length === 0 || products.length === 0} type="submit">{receiving ? "Recebendo e atualizando stock…" : "Confirmar recebimento"}</button></div>
        {suppliers.length === 0 && <p className="text-sm text-amber-800">Cadastre um fornecedor antes de receber uma compra.</p>}
      </form>
    </section>
    <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7"><h2 className="font-bold text-slate-950">Recebimentos recentes</h2>{loading ? <p className="mt-4 text-sm text-slate-500">Carregando…</p> : purchases.length === 0 ? <p className="mt-4 text-sm text-slate-500">Nenhuma compra recebida nesta loja.</p> : <ul className="mt-3 divide-y divide-slate-100">{purchases.map((purchase) => <li className="flex flex-wrap justify-between gap-2 py-3 text-sm" key={purchase.id}><span className="font-semibold">{suppliers.find((supplier) => supplier.id === purchase.supplier_id)?.name ?? "Fornecedor"}</span><span className="text-slate-500">{new Date(purchase.created_at).toLocaleString("pt-PT")} · {purchase.status}</span><span className="font-mono text-xs text-slate-400">{purchase.id.slice(0, 8)}</span></li>)}</ul>}</section>
  </div>;
}
