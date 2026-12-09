import { useState } from "react";
import type { FormEvent } from "react";
import { Store } from "lucide-react";
import { useUser } from "../contexts/AuthContext";
import { useToast } from "../hooks/useToast";

export default function CadastroLoja() {
  const { role } = useUser();
  const { toast } = useToast();
  const [nome, setNome] = useState("");
  const [cnpj, setCnpj] = useState("");

  if (role !== "owner" && role !== "admin" && role !== "manager") return <p className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">Apenas responsáveis e gerentes podem cadastrar lojas.</p>;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    toast("Cadastro em preparação", { description: "A gravação será ativada após validar as políticas RLS do PostgreSQL.", variant: "info" });
  };

  return (
    <section className="max-w-2xl rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-800"><Store aria-hidden="true" size={22} /></span>
      <h1 className="mt-5 text-2xl font-bold tracking-tight text-slate-950">Cadastrar loja</h1>
      <p className="mt-2 text-sm leading-6 text-slate-600">Formulário visual pronto. A persistência será ativada com a camada de dados PostgreSQL.</p>
      <form className="mt-6 space-y-5" onSubmit={handleSubmit}>
        <div>
          <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="store-name">Nome da loja</label>
          <input className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10" id="store-name" onChange={(event) => setNome(event.target.value)} placeholder="Ex.: Farmabis Centro" required value={nome} />
        </div>
        <div>
          <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="store-cnpj">CNPJ</label>
          <input className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10" id="store-cnpj" onChange={(event) => setCnpj(event.target.value)} placeholder="00.000.000/0000-00" required value={cnpj} />
        </div>
        <button className="rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-800" type="submit">Salvar loja</button>
      </form>
    </section>
  );
}
