import { useState } from "react";
import { Link } from "react-router-dom";
import { Menu, Pill, X } from "lucide-react";

const links = [
  { href: "#recursos", label: "Recursos" },
  { href: "#beneficios", label: "Benefícios" },
  { href: "#sobre", label: "Sobre" },
];

export default function Header() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8">
        <Link aria-label="Farmabis, início" className="flex items-center gap-2.5" to="/">
          <span className="flex size-10 items-center justify-center rounded-2xl bg-emerald-700 text-white shadow-lg shadow-emerald-900/15">
            <Pill aria-hidden="true" size={21} />
          </span>
          <span className="text-xl font-extrabold tracking-tight text-slate-950">
            FARMA<span className="text-emerald-700">BIS</span>
          </span>
        </Link>

        <nav aria-label="Navegação principal" className="hidden items-center gap-8 md:flex">
          {links.map((link) => (
            <a className="text-sm font-medium text-slate-600 transition hover:text-emerald-800" href={link.href} key={link.href}>
              {link.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <Link className="rounded-full px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100" to="/login">
            Entrar
          </Link>
          <Link className="rounded-full bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-emerald-900/15 transition hover:bg-emerald-800" to="/login">
            Acessar sistema
          </Link>
        </div>

        <button
          aria-expanded={menuOpen}
          aria-label={menuOpen ? "Fechar menu" : "Abrir menu"}
          className="inline-flex size-10 items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 md:hidden"
          onClick={() => setMenuOpen((open) => !open)}
          type="button"
        >
          {menuOpen ? <X aria-hidden="true" size={21} /> : <Menu aria-hidden="true" size={21} />}
        </button>
      </div>

      {menuOpen && (
        <nav aria-label="Navegação móvel" className="border-t border-slate-100 bg-white px-5 py-4 md:hidden">
          <div className="mx-auto flex max-w-7xl flex-col gap-2">
            {links.map((link) => (
              <a className="rounded-xl px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50" href={link.href} key={link.href} onClick={() => setMenuOpen(false)}>
                {link.label}
              </a>
            ))}
            <Link className="mt-2 rounded-xl bg-emerald-700 px-4 py-3 text-center text-sm font-semibold text-white" onClick={() => setMenuOpen(false)} to="/login">
              Acessar sistema
            </Link>
          </div>
        </nav>
      )}
    </header>
  );
}
