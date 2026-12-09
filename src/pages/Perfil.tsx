import { Mail, ShieldCheck, UserRound } from "lucide-react";
import { useUser } from "../contexts/AuthContext";

export default function Perfil() {
  const { uid, email, displayName, role, lojaNome, isPlatformAdmin } = useUser();

  return (
    <section className="max-w-2xl rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-800"><UserRound aria-hidden="true" size={22} /></span>
      <h1 className="mt-5 text-2xl font-bold tracking-tight text-slate-950">Meu perfil</h1>
      <p className="mt-2 text-sm text-slate-600">Informações da conta autenticada.</p>
      <dl className="mt-7 divide-y divide-slate-100">
        <div className="flex items-start gap-4 py-4"><UserRound aria-hidden="true" className="mt-0.5 text-slate-400" size={18} /><div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Nome</dt><dd className="mt-1 text-sm font-medium text-slate-900">{displayName || "Não informado"}</dd></div></div>
        <div className="flex items-start gap-4 py-4"><Mail aria-hidden="true" className="mt-0.5 text-slate-400" size={18} /><div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">E-mail</dt><dd className="mt-1 text-sm font-medium text-slate-900">{email || "Não informado"}</dd></div></div>
        <div className="flex items-start gap-4 py-4"><ShieldCheck aria-hidden="true" className="mt-0.5 text-slate-400" size={18} /><div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Perfil de acesso</dt><dd className="mt-1 text-sm font-medium text-slate-900">{isPlatformAdmin ? `Administrador geral · ${role ?? "plataforma"}` : role}</dd></div></div>
        <div className="flex items-start gap-4 py-4"><UserRound aria-hidden="true" className="mt-0.5 text-slate-400" size={18} /><div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Loja vinculada</dt><dd className="mt-1 text-sm font-medium text-slate-900">{lojaNome || "Nenhuma"}</dd></div></div>
        <div className="flex items-start gap-4 py-4"><ShieldCheck aria-hidden="true" className="mt-0.5 text-slate-400" size={18} /><div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Identificador</dt><dd className="mt-1 break-all font-mono text-xs text-slate-600">{uid}</dd></div></div>
      </dl>
      <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm leading-6 text-amber-900">Alteração de senha e dados pessoais ainda não estão disponíveis nesta versão.</p>
    </section>
  );
}
