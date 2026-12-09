import { ArrowDown, ArrowRight, BadgeCheck, PackageCheck, TrendingUp } from "lucide-react";
import { Link } from "react-router-dom";

export default function HeroSection() {
  return (
    <section className="relative isolate overflow-hidden bg-slate-950 text-white">
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_75%_25%,rgba(16,185,129,.26),transparent_42%),radial-gradient(ellipse_at_5%_90%,rgba(14,116,144,.22),transparent_35%)]" />
      <div className="mx-auto grid max-w-7xl items-center gap-14 px-5 py-20 sm:px-8 sm:py-28 lg:grid-cols-[1.02fr_.98fr] lg:gap-16 lg:py-32">
        <div className="max-w-2xl">
          <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-emerald-300/20 bg-emerald-300/10 px-3.5 py-2 text-xs font-semibold tracking-wide text-emerald-200">
            <BadgeCheck aria-hidden="true" size={15} /> GESTÃO feita para farmácias
          </div>
          <h1 className="text-4xl font-bold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
            Sua farmácia mais organizada. <span className="text-emerald-300">Seu dia mais leve.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-8 text-slate-300">
            Reúna vendas, estoque e operação em um só lugar, com uma experiência simples para a rotina da sua equipe.
          </p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <Link className="inline-flex items-center justify-center gap-2 rounded-full bg-emerald-400 px-6 py-3.5 text-sm font-bold text-slate-950 transition hover:bg-emerald-300" to="/login">
              Conhecer o sistema <ArrowRight aria-hidden="true" size={17} />
            </Link>
            <a className="inline-flex items-center justify-center gap-2 rounded-full border border-white/15 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-white/10" href="#recursos">
              Ver recursos <ArrowDown aria-hidden="true" size={16} />
            </a>
          </div>
          <div className="mt-10 flex flex-wrap gap-x-6 gap-y-3 text-sm text-slate-300">
            <span className="inline-flex items-center gap-2"><PackageCheck aria-hidden="true" className="text-emerald-300" size={17} /> Estoque acompanhado</span>
            <span className="inline-flex items-center gap-2"><TrendingUp aria-hidden="true" className="text-emerald-300" size={17} /> Vendas organizadas</span>
          </div>
        </div>

        <div aria-label="Prévia ilustrativa do painel Farmabis" className="relative mx-auto w-full max-w-xl">
          <div aria-hidden="true" className="absolute -inset-5 rounded-[2.5rem] bg-emerald-400/10 blur-2xl" />
          <div className="relative overflow-hidden rounded-[1.75rem] border border-white/10 bg-white p-4 text-slate-900 shadow-2xl shadow-black/30 sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <p className="text-xs font-medium text-slate-500">VISÃO GERAL</p>
                <p className="mt-1 text-lg font-bold">Resumo da operação</p>
              </div>
              <span className="rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">Prévia</span>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3">
              {[
                { label: "Vendas", value: "Acompanhe o movimento", tone: "bg-emerald-50 text-emerald-800" },
                { label: "Estoque", value: "Veja o que precisa de atenção", tone: "bg-amber-50 text-amber-800" },
              ].map((item) => (
                <div className="rounded-2xl border border-slate-100 p-4" key={item.label}>
                  <span className={`inline-flex rounded-lg px-2.5 py-1 text-xs font-semibold ${item.tone}`}>{item.label}</span>
                  <p className="mt-3 text-sm font-semibold leading-5 text-slate-700">{item.value}</p>
                  <div aria-hidden="true" className="mt-4 h-1.5 overflow-hidden rounded-full bg-slate-100"><span className="block h-full w-2/3 rounded-full bg-emerald-500" /></div>
                </div>
              ))}
            </div>
            <div className="mt-3 rounded-2xl bg-slate-50 p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold">Rotina em um só painel</p>
                <TrendingUp aria-hidden="true" className="text-emerald-700" size={18} />
              </div>
              <div className="mt-4 flex h-20 items-end gap-2" aria-hidden="true">
                {[38, 55, 44, 72, 58, 85, 67, 96, 73, 88, 62, 78].map((height, index) => (
                  <span className={`flex-1 rounded-t-md ${index === 7 ? "bg-emerald-600" : "bg-emerald-200"}`} key={height + index} style={{ height: `${height}%` }} />
                ))}
              </div>
              <p className="mt-2 text-[11px] text-slate-500">Ilustração demonstrativa — não representa dados reais.</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
