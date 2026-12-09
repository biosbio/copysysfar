import { useMemo, useState } from "react";
import { Barcode, CircleAlert, Package, Trash2 } from "lucide-react";
import { useUser } from "../contexts/AuthContext";
import { useToast } from "../hooks/useToast";

const demoProducts = [
  { barcode: "7891234567890", name: "Aspirina 500 mg", price: 1500 },
  { barcode: "7891234567891", name: "Paracetamol 500 mg", price: 850 },
  { barcode: "7891234567892", name: "Dipirona 500 mg", price: 590 },
];

interface CartItem {
  barcode: string;
  name: string;
  price: number;
  quantity: number;
}

const paymentMethods = [
  { id: "dinheiro", label: "Dinheiro", instruction: "Receba o valor e confira o troco antes de confirmar." },
  { id: "cartao", label: "Cartão", instruction: "Passe o cartão na maquininha. Confirme somente depois da aprovação exibida nela." },
  { id: "orange-money", label: "Orange Money", instruction: "Confira o recebimento no aplicativo ou canal Orange Money antes de confirmar." },
  { id: "mobile-money", label: "Mobile Money", instruction: "Confira o recebimento no aplicativo ou canal Mobile Money antes de confirmar." },
] as const;

const formatCurrency = (value: number) => new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "XOF",
  maximumFractionDigits: 0,
}).format(value);

export default function PDV() {
  const { lojaId } = useUser();
  const { toast } = useToast();
  const [cart, setCart] = useState<CartItem[]>([]);
  const [barcode, setBarcode] = useState("");
  const [payment, setPayment] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<(typeof paymentMethods)[number]["id"]>("dinheiro");
  const [manualConfirmed, setManualConfirmed] = useState(false);
  const total = useMemo(() => cart.reduce((sum, item) => sum + item.price * item.quantity, 0), [cart]);
  const paid = Number(payment) || 0;

  const addProduct = (value: string) => {
    const product = demoProducts.find((item) => item.barcode === value.trim());
    if (!product) {
      toast("Produto não encontrado", { description: "Esta demonstração reconhece apenas três códigos de exemplo.", variant: "error" });
      return;
    }
    setCart((current) => {
      const existing = current.find((item) => item.barcode === product.barcode);
      if (existing) return current.map((item) => item.barcode === product.barcode ? { ...item, quantity: item.quantity + 1 } : item);
      return [...current, { ...product, quantity: 1 }];
    });
    setBarcode("");
  };

  const clearCart = () => {
    setCart([]);
    setPayment("");
    setManualConfirmed(false);
  };

  const selectedPayment = paymentMethods.find((method) => method.id === paymentMethod) ?? paymentMethods[0];
  const canConfirm = manualConfirmed && (paymentMethod !== "dinheiro" || paid >= total);

  if (!lojaId) return <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900"><CircleAlert aria-hidden="true" className="mt-0.5 shrink-0" size={18} /><p>Vincule uma loja à sua conta antes de acessar o PDV.</p></div>;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <p className="text-sm font-semibold text-emerald-700">Ponto de venda</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Caixa</h1>
        <p className="mt-2 text-sm text-slate-600">Modo demonstração: os produtos e as vendas não são gravados.</p>
      </header>

      <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7">
        <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="barcode">Código de barras</label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Barcode aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={19} />
            <input autoFocus className="w-full rounded-xl border border-slate-300 py-3 pl-12 pr-4 text-sm outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10" id="barcode" onChange={(event) => setBarcode(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && barcode.trim()) addProduct(barcode); }} placeholder="Digite ou escaneie um código" value={barcode} />
          </div>
          <button className="rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-800" onClick={() => addProduct(barcode)} type="button">Adicionar</button>
        </div>
      </section>

      <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-slate-950">Itens da venda</h2>
          <button className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-slate-500 hover:bg-slate-100 disabled:opacity-40" disabled={!cart.length} onClick={clearCart} type="button"><Trash2 aria-hidden="true" size={15} /> Limpar</button>
        </div>
        {!cart.length ? (
          <div className="py-12 text-center">
            <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500"><Package aria-hidden="true" size={21} /></span>
            <p className="mt-4 text-sm font-semibold text-slate-700">Carrinho vazio</p>
            <p className="mt-1 text-xs text-slate-500">Adicione um produto para iniciar a demonstração.</p>
          </div>
        ) : (
          <div className="mt-5 divide-y divide-slate-100">
            {cart.map((item) => (
              <div className="flex items-center justify-between gap-4 py-4" key={item.barcode}>
                <div><p className="font-semibold text-slate-900">{item.name}</p><p className="mt-1 text-xs text-slate-500">{item.quantity} × {formatCurrency(item.price)}</p></div>
                <p className="font-bold text-slate-900">{formatCurrency(item.price * item.quantity)}</p>
              </div>
            ))}
          </div>
        )}
        <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-5">
          <span className="font-semibold text-slate-600">Total</span>
          <span className="text-2xl font-extrabold text-slate-950">{formatCurrency(total)}</span>
        </div>
      </section>

      {total > 0 && (
        <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7">
          <h2 className="text-lg font-bold text-slate-950">Forma de pagamento</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">Pagamento feito fora do Farmabis. O vendedor confere o recebimento no canal escolhido e confirma manualmente.</p>
          <fieldset className="mt-5">
            <legend className="mb-3 text-sm font-semibold text-slate-700">Selecione o método</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {paymentMethods.map((method) => (
                <label className={`cursor-pointer rounded-2xl border p-4 transition ${paymentMethod === method.id ? "border-emerald-700 bg-emerald-50 ring-2 ring-emerald-700/10" : "border-slate-200 hover:border-slate-300"}`} key={method.id}>
                  <span className="flex items-center gap-3">
                    <input checked={paymentMethod === method.id} className="accent-emerald-700" name="payment-method" onChange={() => { setPaymentMethod(method.id); setPayment(""); setManualConfirmed(false); }} type="radio" value={method.id} />
                    <span className="text-sm font-bold text-slate-900">{method.label}</span>
                  </span>
                  <span className="mt-2 block pl-6 text-xs leading-5 text-slate-600">{method.instruction}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="mt-5 rounded-2xl bg-slate-50 p-4">
            <p className="text-sm font-semibold text-slate-900">Valor a receber: {formatCurrency(total)}</p>
            {paymentMethod === "dinheiro" && (
              <>
                <label className="mb-2 mt-4 block text-sm font-semibold text-slate-700" htmlFor="cash">Valor recebido (XOF)</label>
                <input className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10 sm:max-w-xs" id="cash" min={total} onChange={(event) => setPayment(event.target.value)} step="1" type="number" value={payment} />
                <p className="mt-3 text-sm text-slate-600">Troco: <strong className="text-slate-900">{formatCurrency(Math.max(0, paid - total))}</strong></p>
              </>
            )}
            <p className="mt-3 text-sm leading-6 text-slate-600">{selectedPayment.instruction}</p>
          </div>

          <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
            <input checked={manualConfirmed} className="mt-1 accent-emerald-700" onChange={(event) => setManualConfirmed(event.target.checked)} type="checkbox" />
            <span>Conferi o recebimento fora do sistema e confirmo manualmente.</span>
          </label>
          <button className="mt-5 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50" disabled={!canConfirm} onClick={() => toast("Confirmação manual demonstrativa", { description: "O Farmabis não processa nem verifica a transação. A gravação real da venda ainda depende da RPC transacional PostgreSQL." })} type="button">Confirmar recebimento</button>
        </section>
      )}
    </div>
  );
}
