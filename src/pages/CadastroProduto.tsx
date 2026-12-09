import { useState } from "react";
import type { FormEvent } from "react";
import { Boxes } from "lucide-react";
import { useUser } from "../contexts/AuthContext";
import { useToast } from "../hooks/useToast";

export default function CadastroProduto() {
  const { role, lojaId } = useUser();
  const { toast } = useToast();
  const [nome, setNome] = useState("");
  const [codigo, setCodigo] = useState("");
  const [preco, setPreco] = useState("");
  const [estoque, setEstoque] = useState("0");

  const canManage = role === "owner" || role === "admin" || role === "manager";
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    toast("Cadastro em preparação", { description: "A gravação será ligada ao catálogo PostgreSQL após validar a RLS e o escopo da loja.", variant: "info" });
  };

  if (!lojaId) return <p className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">Vincule uma loja à sua conta antes de cadastrar produtos.</p>;
  if (!canManage) return <p className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">Apenas responsáveis e gerentes podem cadastrar produtos.</p>;

  return (
    <section className="max-w-2xl rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-800"><Boxes aria-hidden="true" size={22} /></span>
      <h1 className="mt-5 text-2xl font-bold tracking-tight text-slate-950">Cadastrar produto</h1>
      <p className="mt-2 text-sm leading-6 text-slate-600">Adicione as informações do produto. A integração persistente com PostgreSQL ainda está pendente.</p>
      <form className="mt-6 space-y-5" onSubmit={handleSubmit}>
        <div>
          <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="product-name">Nome</label>
          <input className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10" id="product-name" onChange={(event) => setNome(event.target.value)} required value={nome} />
        </div>
        <div>
          <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="product-code">Código de barras</label>
          <input className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10" id="product-code" onChange={(event) => setCodigo(event.target.value)} required value={codigo} />
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="product-price">Preço (XOF)</label>
            <input className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10" id="product-price" min="0" onChange={(event) => setPreco(event.target.value)} required step="1" type="number" value={preco} />
          </div>
          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="product-stock">Estoque inicial</label>
            <input className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10" id="product-stock" min="0" onChange={(event) => setEstoque(event.target.value)} required step="1" type="number" value={estoque} />
          </div>
        </div>
        <button className="rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-800" type="submit">Cadastrar produto</button>
      </form>
    </section>
  );
}
