import { ArrowRight, Boxes, ClipboardList, Store } from "lucide-react";
import { Link } from "react-router-dom";
import { useUser } from "../contexts/AuthContext";

const shortcuts = [
  { title: "Gerenciar lojas", text: "Consulte as unidades da sua operação.", href: "/app/loja", icon: Store },
  { title: "Cadastrar produto", text: "Acesse o formulário de produtos.", href: "/app/produtos", icon: Boxes },
  { title: "Abrir PDV", text: "Veja a interface do ponto de venda.", href: "/app/pdv", icon: ClipboardList },
];

export default function Dashboard() {
  const { displayName, role } = useUser();

  return (
    <div className="space-y-8">
      <header>
        <p className="text-sm font-semibold text-emerald-700">Painel da operação</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Olá{displayName ? `, ${displayName}` : ""}</h1>
        <p className="mt-2 text-slate-600">Perfil de acesso: <span className="font-semibold capitalize">{role}</span></p>
      </header>

      <section aria-label="Atalhos" className="grid gap-4 md:grid-cols-3">
        {shortcuts.map(({ title, text, href, icon: Icon }) => (
          <Link className="group rounded-3xl border border-slate-200 bg-white p-6 transition hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-lg" key={href} to={href}>
            <span className="flex size-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-800"><Icon aria-hidden="true" size={21} /></span>
            <h2 className="mt-5 flex items-center justify-between font-bold text-slate-950">{title}<ArrowRight aria-hidden="true" className="text-emerald-700 transition group-hover:translate-x-1" size={17} /></h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">{text}</p>
          </Link>
        ))}
      </section>

      <section className="rounded-3xl border border-dashed border-slate-300 bg-white p-7">
        <h2 className="text-lg font-bold text-slate-950">Resumo da operação</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Os indicadores aparecerão aqui quando lojas, produtos e vendas estiverem ligados ao PostgreSQL. Os números demonstrativos foram removidos para não confundir com dados reais.</p>
      </section>
    </div>
  );
}
