import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { KeyRound, Mail, ShieldCheck, UserRound } from "lucide-react";
import { useUser } from "../contexts/AuthContext";
import { useToast } from "../hooks/useToast";
import { supabase } from "../lib/supabase";

type Enrollment = { factorId: string; qrCode: string; secret: string };

function AdminMfaSettings() {
  const user = useUser();
  const { toast } = useToast();
  const location = useLocation();
  const [factorId, setFactorId] = useState<string | null>(null);
  const [verifiedFactorId, setVerifiedFactorId] = useState<string | null>(null);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let active = true;
    void supabase.auth.mfa.listFactors().then(({ data, error }) => {
      if (!active) return;
      const factor = data?.totp.find((item) => item.status === "verified");
      setVerifiedFactorId(factor?.id ?? null);
      setFactorId(factor?.id ?? null);
      setLoadError(Boolean(error));
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const startChallenge = async (id: string) => {
    const { data, error } = await supabase.auth.mfa.challenge({ factorId: id });
    if (error) throw error;
    setChallengeId(data.id);
    setFactorId(id);
  };

  const enroll = async () => {
    setWorking(true);
    try {
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Farmabis administrativo" });
      if (error) throw error;
      setEnrollment({ factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret });
      await startChallenge(data.id);
    } catch (error) {
      toast("Não foi possível iniciar o MFA", { description: error instanceof Error ? error.message : "Tente novamente.", variant: "error" });
    } finally {
      setWorking(false);
    }
  };

  const verify = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!factorId || !challengeId || code.length !== 6) return;
    setWorking(true);
    const { error } = await supabase.auth.mfa.verify({ factorId, challengeId, code });
    if (error) {
      setChallengeId(null);
      setWorking(false);
      toast("Código não confirmado", { description: "Confira o código de seis dígitos no aplicativo autenticador e tente novamente.", variant: "error" });
      return;
    }
    await user.refreshProfile();
    setVerifiedFactorId(factorId);
    setEnrollment(null);
    setCode("");
    setWorking(false);
    toast("MFA ativo", { description: "A conta administrativa agora está protegida por verificação em duas etapas.", variant: "success" });
  };

  const verified = Boolean(verifiedFactorId) && !user.mfaNeedsEnrollment && !user.mfaNeedsChallenge;
  const returnPath = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname ?? "/app";

  return <section className="max-w-2xl rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
    <div className="flex items-center gap-3"><span className="flex size-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-800"><KeyRound size={20} /></span><h2 className="text-lg font-bold text-slate-950">Autenticação em duas etapas</h2></div>
    <p className="mt-3 text-sm leading-6 text-slate-600">Ações administrativas exigem uma senha temporária do aplicativo autenticador.</p>
    {loading ? <p className="mt-5 text-sm text-slate-500">Consultando os fatores de acesso…</p> : loadError ? <p className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">Não foi possível consultar o MFA. Atualize a página e tente novamente.</p> : verified ? <div className="mt-5 rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-900">MFA verificado nesta sessão. <Link className="underline" to={returnPath}>Continuar</Link></div> : <>
      {enrollment?.qrCode && <div className="mt-5 flex flex-col items-start gap-4 rounded-2xl border border-slate-200 p-4 sm:flex-row sm:items-center"><img alt="QR code para configurar o aplicativo autenticador" className="size-44 rounded-lg border border-slate-200 bg-white p-2" src={enrollment.qrCode} /><div><p className="text-sm font-bold text-slate-900">Leia o QR code no aplicativo autenticador</p><p className="mt-2 text-xs text-slate-600">Se não puder escanear, introduza esta chave manualmente:</p><code className="mt-2 block break-all rounded bg-slate-100 p-2 text-xs">{enrollment.secret}</code></div></div>}
      {!challengeId && factorId && (verifiedFactorId || enrollment) && <button className="mt-5 rounded-xl border border-emerald-700 px-4 py-3 text-sm font-bold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50" disabled={working} onClick={() => { setWorking(true); void startChallenge(factorId).catch(() => toast("Verificação indisponível", { variant: "error" })).finally(() => setWorking(false)); }} type="button">{working ? "Preparando…" : enrollment ? "Gerar outro código" : "Verificar autenticador"}</button>}
      {!verifiedFactorId && !enrollment && <button className="mt-5 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50" disabled={working} onClick={() => void enroll()} type="button">{working ? "Preparando…" : "Configurar autenticador"}</button>}
      {challengeId && <form className="mt-5 flex flex-col gap-3 sm:flex-row" onSubmit={(event) => void verify(event)}><label className="flex-1 text-sm font-semibold text-slate-700" htmlFor="mfa-code">Código temporário de seis dígitos<input autoComplete="one-time-code" className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 font-mono text-lg tracking-[.3em]" id="mfa-code" inputMode="numeric" maxLength={6} minLength={6} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} pattern="[0-9]{6}" required value={code} /></label><button className="self-end rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50" disabled={working || code.length !== 6} type="submit">{working ? "Verificando…" : "Confirmar MFA"}</button></form>}
    </>}
  </section>;
}

export default function Perfil() {
  const { uid, email, displayName, role, lojaNome, isPlatformAdmin, mfaRequired } = useUser();

  return (
    <>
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
    </section>
    {mfaRequired && <AdminMfaSettings />}
    </>
  );
}
