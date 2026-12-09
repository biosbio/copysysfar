import { ArrowUpRight, Boxes, ClipboardCheck, Store } from "lucide-react";

const modules = [
  { icon: Store, value: "01", title: "Operação", text: "Vendas e atendimento em um fluxo organizado." },
  { icon: Boxes, value: "02", title: "Controle", text: "Produtos e estoque em uma visão centralizada." },
  { icon: ClipboardCheck, value: "03", title: "Equipe", text: "Perfis previstos para separar responsabilidades." },
];

export default function StatsCards() {
  return (
    <section className="bg-slate-950 px-5 py-16 text-white sm:px-8" id="sobre">
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <p className="text-sm font-bold uppercase tracking-[.16em] text-emerald-300">Estrutura da plataforma</p>
            <h2 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">Três frentes para organizar a rotina</h2>
          </div>
          <span className="inline-flex items-center gap-2 text-sm text-slate-300">Módulos previstos no sistema <ArrowUpRight aria-hidden="true" size={16} /></span>
        </div>
        <div className="mt-9 grid gap-3 md:grid-cols-3">
          {modules.map(({ icon: Icon, value, title, text }) => (
            <article className="rounded-2xl border border-white/10 bg-white/[.04] p-5" key={title}>
              <div className="flex items-center justify-between">
                <span className="text-2xl font-extrabold tracking-tight text-emerald-300">{value}</span>
                <Icon aria-hidden="true" className="text-slate-300" size={19} />
              </div>
              <h3 className="mt-5 text-xl font-bold">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-300">{text}</p>
            </article>
          ))}
        </div>
        <p className="mt-5 text-xs leading-5 text-slate-400">A interface está em desenvolvimento; alguns módulos e integrações ainda não estão disponíveis.</p>
      </div>
    </section>
  );
}
