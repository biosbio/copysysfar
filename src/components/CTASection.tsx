import { ArrowRight, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";

export default function CTASection() {
  return (
    <section className="bg-white px-5 py-20 sm:px-8 sm:py-24" id="planos">
      <div className="relative isolate mx-auto max-w-7xl overflow-hidden rounded-[2rem] bg-emerald-800 px-6 py-12 text-white sm:px-12 sm:py-16">
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_90%_15%,rgba(167,243,208,.24),transparent_38%)]" />
        <div className="grid items-center gap-8 lg:grid-cols-[1fr_auto]">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-200"><Sparkles aria-hidden="true" size={16} /> FARMA<span className="text-white">BIS</span></span>
            <h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">Conheça a plataforma que está sendo construída para sua farmácia</h2>
            <p className="mt-4 text-sm leading-6 text-emerald-50/85">Entre para acessar a versão atual. Planos, preços e integrações comerciais serão apresentados quando estiverem definidos.</p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row lg:flex-col">
            <Link className="inline-flex items-center justify-center gap-2 rounded-full bg-white px-6 py-3.5 text-sm font-bold text-emerald-900 transition hover:bg-emerald-50" to="/login">Acessar sistema <ArrowRight aria-hidden="true" size={16} /></Link>
            <a className="rounded-full border border-white/25 px-6 py-3.5 text-center text-sm font-semibold text-white transition hover:bg-white/10" href="#recursos">Ver recursos</a>
          </div>
        </div>
      </div>
    </section>
  );
}
