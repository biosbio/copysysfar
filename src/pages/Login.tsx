import { useState } from "react";
import type { FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, LoaderCircle, Pill } from "lucide-react";
import { supabase, supabaseConfigured } from "../lib/supabase";
import { useUser } from "../contexts/AuthContext";
import { useToast } from "../hooks/useToast";

type LoginLocationState = { from?: { pathname?: string } };

function friendlyAuthError(error: unknown) {
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  if (message.includes("invalid login credentials") || message.includes("invalid email or password")) return "E-mail ou senha inválidos.";
  if (message.includes("already registered") || message.includes("already been registered")) return "Este e-mail já possui uma conta.";
  if (message.includes("password should be at least") || message.includes("password is too short")) return "A senha precisa ter pelo menos 6 caracteres.";
  if (message.includes("rate limit") || message.includes("too many requests")) return "Muitas tentativas. Aguarde um pouco e tente novamente.";
  if (message.includes("fetch") || message.includes("network")) return "Não foi possível contactar o Supabase. Verifique se o servidor local está ativo.";
  return "Não foi possível concluir o acesso. Confira os dados e tente novamente.";
}

export default function Login() {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [modo, setModo] = useState<"login" | "cadastro" | "recuperar" | "redefinir">("login");
  const [submitting, setSubmitting] = useState(false);
  const user = useUser();
  const navigate = useNavigate();
  const location = useLocation();
  const recoveryLink = new URLSearchParams(location.search).get("mode") === "redefinir";
  const activeMode = recoveryLink ? "redefinir" : modo;
  const { toast } = useToast();
  const returnTo = (location.state as LoginLocationState | null)?.from?.pathname ?? "/app";

  if (user.loading) return <div className="grid min-h-screen place-items-center text-sm text-slate-500">Carregando…</div>;
  if (user.uid && activeMode !== "redefinir") return <Navigate replace to={returnTo} />;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabaseConfigured) {
      toast("Supabase ainda não configurado", { description: "Copie .env.example para .env.local e preencha a URL e a chave pública da instância local.", variant: "error" });
      return;
    }
    setSubmitting(true);
    try {
      if (activeMode === "recuperar") {
        const redirectTo = new URL("/login?mode=redefinir", window.location.origin).toString();
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });
        if (error) throw error;
        toast("Verifique seu e-mail", { description: "Se este endereço estiver cadastrado, enviaremos um link para redefinir a senha.", variant: "success" });
        setSubmitting(false);
        return;
      }
      if (activeMode === "redefinir") {
        const { error } = await supabase.auth.updateUser({ password: senha });
        if (error) throw error;
        toast("Senha atualizada", { description: "Sua nova senha já pode ser usada para entrar.", variant: "success" });
        navigate("/app", { replace: true });
        return;
      }
      if (activeMode === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha });
        if (error) throw error;
      } else {
        const name = displayName.trim() || email.split("@")[0];
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password: senha,
          options: { data: { display_name: name } },
        });
        if (error) throw error;
        if (!data.session) {
          toast("Confirme o seu e-mail", { description: "Depois de confirmar e entrar, vamos configurar a sua farmácia.", variant: "success" });
          setSubmitting(false);
          return;
        }
      }
      navigate(returnTo, { replace: true });
    } catch (error) {
      toast(friendlyAuthError(error), { variant: "error" });
      setSubmitting(false);
    }
  };

  return (
    <main className="grid min-h-screen bg-slate-50 lg:grid-cols-2">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-slate-950 p-10 text-white lg:flex xl:p-14">
        <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(ellipse_at_25%_20%,rgba(16,185,129,.28),transparent_40%)]" />
        <Link className="relative inline-flex w-fit items-center gap-2.5" to="/">
          <span className="flex size-10 items-center justify-center rounded-2xl bg-emerald-700"><Pill aria-hidden="true" size={21} /></span>
          <span className="text-xl font-extrabold">FARMA<span className="text-emerald-300">BIS</span></span>
        </Link>
        <div className="relative max-w-lg pb-10">
          <p className="text-sm font-bold uppercase tracking-[.16em] text-emerald-300">Gestão para sua farmácia</p>
          <h1 className="mt-4 text-4xl font-bold leading-tight xl:text-5xl">Sua operação, em um só lugar.</h1>
          <p className="mt-5 max-w-md leading-7 text-slate-300">Acesse o painel Farmabis para acompanhar sua rotina de vendas, estoque e lojas.</p>
        </div>
        <p className="relative text-xs text-slate-400">Acesso protegido pelo Supabase Auth.</p>
      </section>

      <section className="flex items-center justify-center px-5 py-12 sm:px-10">
        <div className="w-full max-w-md">
          <Link className="mb-10 inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-emerald-800 lg:hidden" to="/">
            <ArrowLeft aria-hidden="true" size={16} /> Voltar ao início
          </Link>
          <div className="mb-8 lg:mb-10">
            <span className="mb-5 inline-flex size-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-800 lg:hidden"><Pill aria-hidden="true" size={23} /></span>
            <p className="text-sm font-bold uppercase tracking-[.14em] text-emerald-700">{activeMode === "login" ? "Bem-vindo de volta" : activeMode === "cadastro" ? "Crie seu acesso" : activeMode === "recuperar" ? "Recuperar acesso" : "Nova senha"}</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">{activeMode === "login" ? "Entre na sua conta" : activeMode === "cadastro" ? "Cadastre sua conta" : activeMode === "recuperar" ? "Redefina sua senha" : "Escolha outra senha"}</h1>
            <p className="mt-2 text-sm leading-6 text-slate-600">{activeMode === "login" ? "Use seu e-mail e senha cadastrados." : activeMode === "cadastro" ? "Crie um acesso para começar a configurar sua operação." : activeMode === "recuperar" ? "Enviaremos um link seguro para o seu endereço de e-mail." : "Defina uma senha nova para sua conta."}</p>
          </div>

          <form className="space-y-5" onSubmit={handleSubmit}>
            {activeMode === "cadastro" && (
              <div>
                <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="display-name">Nome</label>
                <input autoComplete="name" className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10" id="display-name" onChange={(event) => setDisplayName(event.target.value)} placeholder="Seu nome" value={displayName} />
              </div>
            )}
            {activeMode !== "redefinir" && <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="email">E-mail</label>
              <input autoComplete="email" className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10" id="email" onChange={(event) => setEmail(event.target.value)} placeholder="voce@farmacia.com" required type="email" value={email} />
            </div>}
            {activeMode !== "recuperar" && <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="password">{activeMode === "redefinir" ? "Nova senha" : "Senha"}</label>
              <input autoComplete={activeMode === "login" ? "current-password" : "new-password"} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10" id="password" minLength={activeMode === "redefinir" ? 8 : 6} onChange={(event) => setSenha(event.target.value)} placeholder={activeMode === "redefinir" ? "Mínimo de 8 caracteres" : "Mínimo de 6 caracteres"} required type="password" value={senha} />
            </div>}
            <button className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3.5 text-sm font-bold text-white transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60" disabled={submitting} type="submit">
              {submitting && <LoaderCircle aria-hidden="true" className="animate-spin" size={17} />}
              {submitting ? "Aguarde…" : activeMode === "login" ? "Entrar" : activeMode === "cadastro" ? "Criar conta" : activeMode === "recuperar" ? "Enviar link de recuperação" : "Salvar nova senha"}
            </button>
          </form>

          <p className="mt-7 text-center text-sm text-slate-600">
            {activeMode === "login" ? "Ainda não tem uma conta?" : activeMode === "cadastro" ? "Já possui uma conta?" : "Lembrou da senha?"}{" "}
            <button className="font-bold text-emerald-800 hover:underline" onClick={() => {
              if (activeMode === "redefinir") navigate("/login", { replace: true });
              setModo(activeMode === "login" ? "cadastro" : "login");
            }} type="button">{activeMode === "login" ? "Cadastre-se" : "Entrar"}</button>
          </p>
          {activeMode === "login" && <p className="mt-3 text-center"><button className="text-sm font-semibold text-emerald-800 hover:underline" onClick={() => setModo("recuperar")} type="button">Esqueceu a senha?</button></p>}
          <p className="mt-8 text-center text-xs text-slate-500">Ao continuar, você concorda com os termos de uso e a política de privacidade.</p>
        </div>
      </section>
    </main>
  );
}
