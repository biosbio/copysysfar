import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Boxes, CalendarClock, ImagePlus, PackagePlus, RefreshCw } from "lucide-react";
import { useUser } from "../contexts/AuthContext";
import { useToast } from "../hooks/useToast";
import { supabase } from "../lib/supabase";

const IMAGE_BUCKET = "product-images";
const MAX_IMAGE_SIZE = 2 * 1024 * 1024;
const formatCurrency = (value: number) => new Intl.NumberFormat("fr-FR", {
  style: "currency", currency: "XOF", maximumFractionDigits: 0,
}).format(value);
const expiryDays = (expiry: string) => Math.ceil((new Date(`${expiry}T00:00:00`).getTime() - new Date(new Date().toDateString()).getTime()) / 86_400_000);

type Product = {
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  sale_price_xof: number;
  image_path: string | null;
  image_url: string | null;
};
type Lot = { id: string; lot_code: string; expiry_date: string; purchase_price_xof: number; on_hand: number };

export default function CadastroProduto() {
  const user = useUser();
  const { toast } = useToast();
  const [nome, setNome] = useState("");
  const [barcode, setBarcode] = useState("");
  const [preco, setPreco] = useState("");
  const [estoque, setEstoque] = useState("0");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [stockByProduct, setStockByProduct] = useState<Record<string, number>>({});
  const [loadedScope, setLoadedScope] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [adjustments, setAdjustments] = useState<Record<string, { delta: string; reason: string }>>({});
  const [adjustingProduct, setAdjustingProduct] = useState<string | null>(null);
  const [lotsByProduct, setLotsByProduct] = useState<Record<string, Lot[]>>({});
  const [lotReceipts, setLotReceipts] = useState<Record<string, { code: string; expiry: string; quantity: string; cost: string }>>({});
  const [lotAdjustments, setLotAdjustments] = useState<Record<string, { delta: string; reason: string }>>({});
  const [savingLot, setSavingLot] = useState<string | null>(null);

  const canManage = user.role === "owner" || user.role === "admin" || user.role === "manager";
  const scope = user.tenantId && user.lojaId ? `${user.tenantId}:${user.lojaId}` : null;
  const loading = Boolean(scope && loadedScope !== scope);
  const imagePreview = useMemo(() => imageFile ? URL.createObjectURL(imageFile) : null, [imageFile]);

  useEffect(() => () => { if (imagePreview) URL.revokeObjectURL(imagePreview); }, [imagePreview]);

  useEffect(() => {
    let active = true;
    if (!user.tenantId || !user.lojaId || !scope) return () => { active = false; };

    void Promise.all([
      supabase.from("products").select("id,name,sku,barcode,sale_price_xof,image_path")
        .eq("tenant_id", user.tenantId).eq("is_active", true).order("name"),
      supabase.from("inventory_balances").select("product_id,on_hand")
        .eq("tenant_id", user.tenantId).eq("store_id", user.lojaId),
      supabase.from("inventory_lot_balances").select("product_id,lot_id,on_hand")
        .eq("tenant_id", user.tenantId).eq("store_id", user.lojaId),
      supabase.from("product_lots").select("id,product_id,lot_code,expiry_date,purchase_price_xof")
        .eq("tenant_id", user.tenantId).order("expiry_date"),
    ]).then(async ([productResult, balanceResult, lotBalanceResult, lotDetailsResult]) => {
      if (!active) return;
      if (productResult.error || balanceResult.error || lotBalanceResult.error || lotDetailsResult.error) {
        setLoadError(true);
        setLoadedScope(scope);
        return;
      }

      const quantities: Record<string, number> = {};
      for (const balance of balanceResult.data ?? []) {
        quantities[balance.product_id] = balance.on_hand;
      }
      const lotDetails = new Map((lotDetailsResult.data ?? []).map((lot) => [lot.id, lot]));
      const productLots: Record<string, Lot[]> = {};
      for (const balance of lotBalanceResult.data ?? []) {
        const lot = lotDetails.get(balance.lot_id);
        if (!lot?.expiry_date || balance.on_hand <= 0) continue;
        const entry = { ...lot, on_hand: balance.on_hand } as Lot;
        (productLots[balance.product_id] ??= []).push(entry);
      }
      const withImages = await Promise.all((productResult.data ?? []).map(async (product) => {
        if (!product.image_path) return { ...product, image_url: null };
        const { data } = await supabase.storage.from(IMAGE_BUCKET).createSignedUrl(product.image_path, 3600);
        return { ...product, image_url: data?.signedUrl ?? null };
      }));
      if (!active) return;
      setProducts(withImages as Product[]);
      setStockByProduct(quantities);
      setLotsByProduct(productLots);
      setLoadError(false);
      setLoadedScope(scope);
    });

    return () => { active = false; };
  }, [user.tenantId, user.lojaId, scope, reloadKey]);

  const handleImage = (file: File | undefined) => {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast("Formato não suportado", { description: "Use uma imagem JPG, PNG ou WebP.", variant: "error" });
      return;
    }
    if (file.size > MAX_IMAGE_SIZE) {
      toast("Imagem muito grande", { description: "O limite por imagem é 2 MB.", variant: "error" });
      return;
    }
    setImageFile(file);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canManage || !user.tenantId || !user.lojaId) return;
    const name = nome.trim();
    const code = barcode.trim();
    const price = Number(preco);
    const quantity = Number(estoque);
    if (!Number.isSafeInteger(price) || price < 0 || !Number.isSafeInteger(quantity) || quantity < 0) {
      toast("Confira os valores", { description: "Preço e estoque devem ser números inteiros iguais ou maiores que zero.", variant: "error" });
      return;
    }

    setSaving(true);
    const productId = crypto.randomUUID();
    const extension = imageFile?.type === "image/png" ? "png" : imageFile?.type === "image/webp" ? "webp" : "jpg";
    const imagePath = imageFile ? `${user.tenantId}/${productId}/${crypto.randomUUID()}.${extension}` : null;
    if (imageFile && imagePath) {
      try {
        const { error: uploadError } = await supabase.storage.from(IMAGE_BUCKET).upload(imagePath, imageFile, {
          contentType: imageFile.type, cacheControl: "3600", upsert: false,
        });
        if (uploadError) throw uploadError;
      } catch {
        setSaving(false);
        toast("Imagem não enviada", { description: "Confirme se o Storage local está iniciado e tente novamente.", variant: "error" });
        return;
      }
    }

    let result: { data: string | null; error: { code: string; message: string } | null };
    try {
      result = await supabase.rpc("create_product_with_stock", {
        target_tenant: user.tenantId,
        target_store: user.lojaId,
        product_id: productId,
        product_name: name,
        product_barcode: code,
        unit_price_xof: price,
        initial_quantity: quantity,
        image_path: imagePath,
      });
    } catch {
      result = { data: null, error: { code: "NETWORK", message: "Network error" } };
    }
    setSaving(false);

    if (result.error || !result.data) {
      if (imagePath) await supabase.storage.from(IMAGE_BUCKET).remove([imagePath]);
      const duplicate = result.error?.code === "23505";
      toast(duplicate ? "Código já cadastrado" : "Produto não salvo", {
        description: duplicate
          ? "Este código de barras já pertence a outro produto desta farmácia."
          : "Confirme a loja, a permissão da sua conta e a ligação ao banco.",
        variant: "error",
      });
      return;
    }

    setNome(""); setBarcode(""); setPreco(""); setEstoque("0"); setImageFile(null);
    toast("Produto cadastrado", { description: `Código do produto: ${code}`, variant: "success" });
    setReloadKey((current) => current + 1);
  };

  const adjustStock = async (product: Product) => {
    if (!canManage || !user.tenantId || !user.lojaId) return;
    const adjustment = adjustments[product.id] ?? { delta: "", reason: "" };
    const delta = Number(adjustment.delta);
    if (!Number.isSafeInteger(delta) || delta === 0 || adjustment.reason.trim().length < 3) {
      toast("Confira o ajuste", { description: "Informe uma quantidade inteira diferente de zero e o motivo.", variant: "error" });
      return;
    }
    setAdjustingProduct(product.id);
    const { data, error } = await supabase.rpc("adjust_inventory_stock", {
      target_tenant: user.tenantId,
      target_store: user.lojaId,
      target_product: product.id,
      quantity_delta: delta,
      adjustment_reason: adjustment.reason.trim(),
    });
    setAdjustingProduct(null);
    if (error || data === null) {
      toast("Estoque não atualizado", { description: error?.message.includes("negative") ? "O ajuste não pode deixar o estoque abaixo de zero." : "Verifique a permissão e tente novamente.", variant: "error" });
      return;
    }
    setAdjustments((current) => ({ ...current, [product.id]: { delta: "", reason: "" } }));
    setStockByProduct((current) => ({ ...current, [product.id]: Number(data) }));
    toast("Estoque atualizado", { description: `${product.name}: ${data} unidade(s).`, variant: "success" });
  };

  const receiveLot = async (product: Product) => {
    if (!canManage || !user.tenantId || !user.lojaId) return;
    const form = lotReceipts[product.id] ?? { code: "", expiry: "", quantity: "", cost: "0" };
    const quantity = Number(form.quantity);
    const cost = Number(form.cost);
    if (!form.code.trim() || !form.expiry || !Number.isSafeInteger(quantity) || quantity <= 0 || !Number.isSafeInteger(cost) || cost < 0) {
      toast("Confira os dados do lote", { description: "Informe código, validade futura, quantidade inteira e custo XOF.", variant: "error" });
      return;
    }
    setSavingLot(product.id);
    const { error } = await supabase.rpc("receive_product_lot", {
      target_tenant: user.tenantId,
      target_store: user.lojaId,
      target_product: product.id,
      lot_code: form.code.trim(),
      expiry_date: form.expiry,
      received_quantity: quantity,
      purchase_price_xof: cost,
    });
    setSavingLot(null);
    if (error) {
      toast("Lote não recebido", { description: error.message.includes("Existing lot") ? "Esse código já existe com outra validade ou custo." : "Verifique o código, a validade e a permissão da conta.", variant: "error" });
      return;
    }
    setLotReceipts((current) => ({ ...current, [product.id]: { code: "", expiry: "", quantity: "", cost: "0" } }));
    toast("Lote recebido", { description: `${quantity} unidade(s) de ${product.name} adicionadas ao estoque.`, variant: "success" });
    setReloadKey((current) => current + 1);
  };

  const adjustLot = async (product: Product, lot: Lot) => {
    if (!canManage || !user.tenantId || !user.lojaId) return;
    const form = lotAdjustments[lot.id] ?? { delta: "", reason: "" };
    const delta = Number(form.delta);
    if (!Number.isSafeInteger(delta) || delta === 0 || form.reason.trim().length < 3) {
      toast("Confira o ajuste do lote", { description: "Informe uma quantidade diferente de zero e o motivo.", variant: "error" });
      return;
    }
    setSavingLot(lot.id);
    const { error } = await supabase.rpc("adjust_inventory_lot", {
      target_tenant: user.tenantId,
      target_store: user.lojaId,
      target_product: product.id,
      target_lot: lot.id,
      quantity_delta: delta,
      adjustment_reason: form.reason.trim(),
    });
    setSavingLot(null);
    if (error) {
      toast("Lote não atualizado", { description: error.message.includes("negative") ? "A saída excede as unidades disponíveis nesse lote." : "Verifique a permissão e tente novamente.", variant: "error" });
      return;
    }
    setLotAdjustments((current) => ({ ...current, [lot.id]: { delta: "", reason: "" } }));
    toast("Lote atualizado", { description: `Estoque total: ${product.name}.`, variant: "success" });
    setReloadKey((current) => current + 1);
  };

  if (!user.lojaId) return <p className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">Vincule uma loja à sua conta antes de consultar o catálogo.</p>;

  return (
    <div className="space-y-7">
      <header>
        <p className="text-sm font-semibold text-emerald-700">Catálogo · {user.lojaNome ?? "Loja"}</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Produtos</h1>
        <p className="mt-2 text-slate-600">O código do produto é gerado a partir do código de barras e compartilhado no catálogo da farmácia.</p>
      </header>

      {canManage && <section className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="flex items-center gap-3"><PackagePlus className="text-emerald-800" size={22} /><h2 className="text-lg font-bold text-slate-950">Cadastrar produto</h2></div>
        <form className="mt-6 grid gap-5 md:grid-cols-2" onSubmit={(event) => void handleSubmit(event)}>
          <label className="text-sm font-semibold text-slate-700">Nome do produto
            <input className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10" maxLength={160} onChange={(event) => setNome(event.target.value)} required value={nome} />
          </label>
          <label className="text-sm font-semibold text-slate-700">Código de barras
            <input autoComplete="off" className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10" maxLength={80} onChange={(event) => setBarcode(event.target.value)} required value={barcode} />
            <span className="mt-2 block text-xs font-normal text-slate-500">Código do produto: <span className="font-mono">{barcode.trim() || "será igual ao código de barras"}</span></span>
          </label>
          <label className="text-sm font-semibold text-slate-700">Preço de venda (XOF)
            <input className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10" min="0" onChange={(event) => setPreco(event.target.value)} required step="1" type="number" value={preco} />
          </label>
          <label className="text-sm font-semibold text-slate-700">Estoque inicial nesta loja
            <input className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10" min="0" onChange={(event) => setEstoque(event.target.value)} required step="1" type="number" value={estoque} />
          </label>
          <label className="text-sm font-semibold text-slate-700 md:col-span-2">Foto do produto (JPG, PNG ou WebP, até 2 MB)
            <span className="mt-2 flex min-h-28 cursor-pointer items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-slate-300 p-4 text-sm text-slate-600 hover:border-emerald-700">
              {imagePreview ? <img alt="Pré-visualização do produto" className="h-24 w-24 rounded-xl object-cover" src={imagePreview} /> : <ImagePlus aria-hidden="true" size={22} />}
              <span>{imageFile?.name ?? "Escolher imagem"}</span>
              <input accept="image/jpeg,image/png,image/webp" className="sr-only" key={imageFile?.name ?? "empty-image"} onChange={(event) => handleImage(event.target.files?.[0])} type="file" />
            </span>
          </label>
          <button className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60 md:col-span-2 md:justify-self-start" disabled={saving} type="submit">
            <PackagePlus size={17} />{saving ? "Salvando produto…" : "Salvar produto e estoque"}
          </button>
        </form>
      </section>}

      <section>
        <div className="mb-4 flex items-center justify-between gap-4"><h2 className="text-xl font-bold text-slate-950">Catálogo da farmácia</h2><span className="text-sm text-slate-500">{products.length} produto(s)</span></div>
        {loading ? <p className="text-sm text-slate-600">Carregando catálogo…</p> : loadError ? (
          <p className="rounded-2xl bg-red-50 p-5 text-sm text-red-800">Não foi possível carregar o catálogo/estoque desta loja.</p>
        ) : products.length ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {products.map((product) => (
              <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" key={product.id}>
                {product.image_url ? <img alt={product.name} className="h-44 w-full object-cover" loading="lazy" src={product.image_url} /> : (
                  <div className="grid h-44 place-items-center bg-emerald-50 text-emerald-800"><Boxes aria-hidden="true" size={42} /></div>
                )}
                <div className="space-y-2 p-4">
                  <h3 className="font-bold text-slate-950">{product.name}</h3>
                  <p className="text-xs text-slate-500">Código: <span className="font-mono">{product.sku ?? product.barcode ?? "—"}</span></p>
                  <p className="text-xs text-slate-500">Barras: <span className="font-mono">{product.barcode ?? "—"}</span></p>
                  <div className="flex items-center justify-between gap-2 pt-2"><span className="font-bold text-emerald-800">{formatCurrency(product.sale_price_xof)}</span><span className="text-xs text-slate-600">Estoque: {stockByProduct[product.id] ?? 0}</span></div>
                  {(lotsByProduct[product.id] ?? []).length > 0 && <div className="space-y-2 border-t border-slate-100 pt-3">
                    <p className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700"><CalendarClock size={14} /> Lotes e validade</p>
                    {(lotsByProduct[product.id] ?? []).map((lot) => {
                      const days = expiryDays(lot.expiry_date);
                      const warning = days < 0 ? "Vencido" : days <= 30 ? `Vence em ${days} dia(s)` : "Dentro da validade";
                      return <div className="rounded-lg bg-slate-50 p-2" key={lot.id}>
                        <div className="flex items-start justify-between gap-2 text-xs">
                          <span><span className="block font-semibold text-slate-800">Lote {lot.lot_code}</span><span className="text-slate-500">Validade: {new Date(`${lot.expiry_date}T00:00:00`).toLocaleDateString("pt-PT")}</span></span>
                          <span className={`text-right font-bold ${days <= 30 ? "text-red-700" : "text-emerald-800"}`}>{warning}<span className="block font-medium text-slate-600">{lot.on_hand} un.</span></span>
                        </div>
                        {canManage && <div className="mt-2 grid gap-2 sm:grid-cols-[.6fr_1fr_auto]">
                          <input aria-label={`Quantidade de ajuste do lote ${lot.lot_code}`} className="min-w-0 rounded-md border border-slate-300 px-2 py-1.5 text-xs" onChange={(event) => setLotAdjustments((current) => ({ ...current, [lot.id]: { delta: event.target.value, reason: current[lot.id]?.reason ?? "" } }))} placeholder="± qtd" step="1" type="number" value={lotAdjustments[lot.id]?.delta ?? ""} />
                          <input aria-label={`Motivo do ajuste do lote ${lot.lot_code}`} className="min-w-0 rounded-md border border-slate-300 px-2 py-1.5 text-xs" maxLength={200} onChange={(event) => setLotAdjustments((current) => ({ ...current, [lot.id]: { delta: current[lot.id]?.delta ?? "", reason: event.target.value } }))} placeholder="Motivo da baixa/ajuste" value={lotAdjustments[lot.id]?.reason ?? ""} />
                          <button className="rounded-md border border-emerald-700 px-2 py-1.5 text-xs font-bold text-emerald-800 disabled:opacity-50" disabled={savingLot === lot.id} onClick={() => void adjustLot(product, lot)} type="button">{savingLot === lot.id ? "…" : "Ajustar"}</button>
                        </div>}
                      </div>;
                    })}
                  </div>}
                  {canManage && <div className="mt-4 space-y-2 border-t border-slate-100 pt-4">
                    <label className="block text-xs font-semibold text-slate-600">Ajuste (+ entrada / − saída)
                      <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" onChange={(event) => setAdjustments((current) => ({ ...current, [product.id]: { delta: event.target.value, reason: current[product.id]?.reason ?? "" } }))} placeholder="Ex.: 10 ou -2" step="1" type="number" value={adjustments[product.id]?.delta ?? ""} />
                    </label>
                    <label className="block text-xs font-semibold text-slate-600">Motivo
                      <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" maxLength={200} onChange={(event) => setAdjustments((current) => ({ ...current, [product.id]: { delta: current[product.id]?.delta ?? "", reason: event.target.value } }))} placeholder="Inventário, perda, devolução…" value={adjustments[product.id]?.reason ?? ""} />
                    </label>
                    <button className="inline-flex items-center gap-2 rounded-lg border border-emerald-700 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50" disabled={adjustingProduct === product.id} onClick={() => void adjustStock(product)} type="button"><RefreshCw size={14} />{adjustingProduct === product.id ? "Atualizando…" : "Aplicar ajuste"}</button>
                  </div>}
                  {canManage && <details className="border-t border-slate-100 pt-3">
                    <summary className="cursor-pointer text-xs font-bold text-emerald-800">Receber lote com validade</summary>
                    <div className="mt-3 grid gap-2">
                      <input aria-label={`Código do lote de ${product.name}`} className="rounded-md border border-slate-300 px-3 py-2 text-xs" maxLength={80} onChange={(event) => setLotReceipts((current) => ({ ...current, [product.id]: { ...(current[product.id] ?? { code: "", expiry: "", quantity: "", cost: "0" }), code: event.target.value } }))} placeholder="Código do lote" value={lotReceipts[product.id]?.code ?? ""} />
                      <label className="text-xs font-semibold text-slate-600">Data de validade<input aria-label={`Validade do lote de ${product.name}`} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-xs" min={new Date().toISOString().slice(0, 10)} onChange={(event) => setLotReceipts((current) => ({ ...current, [product.id]: { ...(current[product.id] ?? { code: "", expiry: "", quantity: "", cost: "0" }), expiry: event.target.value } }))} type="date" value={lotReceipts[product.id]?.expiry ?? ""} /></label>
                      <div className="grid grid-cols-2 gap-2"><input aria-label={`Quantidade recebida do lote de ${product.name}`} className="min-w-0 rounded-md border border-slate-300 px-3 py-2 text-xs" min="1" onChange={(event) => setLotReceipts((current) => ({ ...current, [product.id]: { ...(current[product.id] ?? { code: "", expiry: "", quantity: "", cost: "0" }), quantity: event.target.value } }))} placeholder="Quantidade" step="1" type="number" value={lotReceipts[product.id]?.quantity ?? ""} /><input aria-label={`Custo de compra do lote de ${product.name}`} className="min-w-0 rounded-md border border-slate-300 px-3 py-2 text-xs" min="0" onChange={(event) => setLotReceipts((current) => ({ ...current, [product.id]: { ...(current[product.id] ?? { code: "", expiry: "", quantity: "", cost: "0" }), cost: event.target.value } }))} placeholder="Custo XOF/un." step="1" type="number" value={lotReceipts[product.id]?.cost ?? "0"} /></div>
                      <button className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50" disabled={savingLot === product.id} onClick={() => void receiveLot(product)} type="button"><PackagePlus size={14} />{savingLot === product.id ? "A receber…" : "Registar entrada do lote"}</button>
                    </div>
                  </details>}
                </div>
              </article>
            ))}
          </div>
        ) : <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">Ainda não há produtos nesta farmácia.</p>}
      </section>
    </div>
  );
}
