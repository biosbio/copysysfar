import { Pill } from "lucide-react";
import { Link } from "react-router-dom";

const copyrightYear = new Date().getFullYear();

export default function Footer() {
  return (
    <footer className="bg-slate-950 px-5 pb-8 pt-12 text-white sm:px-8">
      <div className="mx-auto flex max-w-7xl flex-col gap-8 border-b border-white/10 pb-8 sm:flex-row sm:items-center sm:justify-between">
        <Link aria-label="Farmabis, início" className="flex items-center gap-2.5" to="/">
          <span className="flex size-9 items-center justify-center rounded-xl bg-emerald-700"><Pill aria-hidden="true" size={19} /></span>
          <span className="text-lg font-extrabold tracking-tight">FARMA<span className="text-emerald-300">BIS</span></span>
        </Link>
        <nav aria-label="Links do rodapé" className="flex flex-wrap gap-x-6 gap-y-3 text-sm text-slate-300">
          <a className="hover:text-white" href="#recursos">Recursos</a>
          <a className="hover:text-white" href="#beneficios">Benefícios</a>
          <Link className="hover:text-white" to="/login">Acessar sistema</Link>
        </nav>
      </div>
      <p className="mx-auto max-w-7xl pt-6 text-xs text-slate-400">© {copyrightYear} Farmabis. Conteúdo demonstrativo sujeito à validação das funcionalidades.</p>
    </footer>
  );
}
