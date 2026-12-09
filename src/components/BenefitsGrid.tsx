import { Check, HeartHandshake, MousePointer2, ShieldCheck } from "lucide-react";

const benefits = [
  "Informações importantes reunidas em um único fluxo de trabalho.",
  "Interface pensada para facilitar o uso no balcão e na gestão.",
  "Visão organizada para apoiar decisões do dia a dia.",
];

export default function BenefitsGrid() {
  return (
    <section className="bg-emerald-50/70 px-5 py-20 sm:px-8 sm:py-24" id="beneficios">
      <div className="mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-2">
        <div>
          <p className="text-sm font-bold uppercase tracking-[.16em] text-emerald-700">Em desenvolvimento para a rotina real</p>
          <h2 className="mt-3 max-w-xl text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">Menos tarefas espalhadas. Mais clareza para cuidar do negócio.</h2>
          <p className="mt-5 max-w-xl text-base leading-7 text-slate-600">A proposta da Farmabis é reunir os principais fluxos da farmácia em uma experiência direta, para que a equipe encontre o que precisa com facilidade.</p>
          <ul className="mt-7 space-y-4">
            {benefits.map((benefit) => (
              <li className="flex items-start gap-3 text-sm leading-6 text-slate-700" key={benefit}>
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-emerald-700 text-white"><Check aria-hidden="true" size={13} /></span>
                {benefit}
              </li>
            ))}
          </ul>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <article className="rounded-3xl bg-white p-6 shadow-sm sm:translate-y-8">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-sky-50 text-sky-800"><MousePointer2 aria-hidden="true" size={22} /></span>
            <h3 className="mt-5 font-bold text-slate-950">Fluxos mais simples</h3>
            <p className="mt-2 text-sm leading-6 text-slate-600">Ações principais em destaque, com menos etapas para chegar ao que importa.</p>
          </article>
          <article className="rounded-3xl bg-emerald-800 p-6 text-white shadow-xl shadow-emerald-950/10">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-white/10 text-emerald-200"><HeartHandshake aria-hidden="true" size={22} /></span>
            <h3 className="mt-5 font-bold">Mais tempo para atender</h3>
            <p className="mt-2 text-sm leading-6 text-emerald-50/80">Uma visão organizada ajuda a equipe a manter o foco nas pessoas e na operação.</p>
          </article>
          <article className="rounded-3xl bg-slate-950 p-6 text-white shadow-xl shadow-slate-950/10 sm:col-span-2">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-white/10 text-emerald-300"><ShieldCheck aria-hidden="true" size={22} /></span>
            <h3 className="mt-5 font-bold">Acesso organizado por perfil</h3>
            <p className="mt-2 max-w-lg text-sm leading-6 text-slate-300">A estrutura prevista permite organizar responsabilidades conforme a função de cada pessoa na equipe.</p>
          </article>
        </div>
      </div>
    </section>
  );
}
