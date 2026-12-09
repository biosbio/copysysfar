import { ArrowRight, Store } from "lucide-react";
import { Link } from "react-router-dom";
import { useUser } from "../contexts/AuthContext";

export default function Loja() {
  const { role } = useUser();
  const canManage = role === "owner" || role === "admin" || role === "manager";

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-semibold text-emerald-700">Operação</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">{canManage ? "Lojas" : "Minha loja"}</h1>
        <p className="mt-2 text-slate-600">Gerencie as unidades vinculadas à sua conta.</p>
      </header>
      <section className="rounded-3xl border border-slate-200 bg-white p-7">
        <div className="flex size-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-800"><Store aria-hidden="true" size={22} /></div>
        <h2 className="mt-5 text-lg font-bold text-slate-950">Nenhuma loja carregada</h2>
        <p className="mt-2 max-w-xl text-sm leading-6 text-slate-600">A listagem será ligada ao PostgreSQL nesta etapa de migração. A tela não exibe dados fictícios como se fossem lojas cadastradas.</p>
        {canManage && (
          <Link className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-800" to="/app/lojas/nova">
            Cadastrar loja <ArrowRight aria-hidden="true" size={16} />
          </Link>
        )}
      </section>
    </div>
  );
}
