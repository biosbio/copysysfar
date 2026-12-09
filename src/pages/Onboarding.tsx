import { useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Store } from "lucide-react";
import { useUser } from "../contexts/AuthContext";
import { useToast } from "../hooks/useToast";
import { supabase } from "../lib/supabase";

function toSlug(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50);
}

export default function Onboarding() {
  const user = useUser();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [saving, setSaving] = useState(false);

  const handleNameChange = (value: string) => {
    setName(value);
    setSlug(toSlug(value));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    const { error } = await supabase.rpc("bootstrap_tenant", {
      tenant_slug: slug,
      pharmacy_name: name.trim(),
      owner_name: user.displayName || user.email?.split("@")[0] || "Proprietário",
    });
    if (error) {
      const message = error.message.toLowerCase().includes("duplicate")
        ? "Este identificador já está em uso. Escolha outro."
        : "Não foi possível criar a farmácia. Verifique os dados e tente novamente.";
      toast("Configuração não concluída", { description: message, variant: "error" });
      setSaving(false);
      return;
    }

    await user.refreshProfile();
    toast("Farmácia configurada", { description: "A sua área de trabalho já está pronta.", variant: "success" });
    navigate("/app", { replace: true });
  };

  return (
    <section className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-800"><Store aria-hidden="true" size={22} /></span>
      <p className="mt-6 text-sm font-bold uppercase tracking-[.14em] text-emerald-700">Primeiros passos</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Configure a sua farmácia</h1>
      <p className="mt-3 text-sm leading-6 text-slate-600">Vamos criar um espaço isolado para a sua equipa. O nome e a identidade visual poderão ser ajustados nas configurações.</p>
      <form className="mt-7 space-y-5" onSubmit={handleSubmit}>
        <div>
          <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="pharmacy-name">Nome da farmácia</label>
          <input autoComplete="organization" className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10" id="pharmacy-name" onChange={(event) => handleNameChange(event.target.value)} required value={name} />
        </div>
        <div>
          <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="pharmacy-slug">Identificador</label>
          <input autoCapitalize="none" className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10" id="pharmacy-slug" maxLength={50} minLength={3} onChange={(event) => setSlug(toSlug(event.target.value))} pattern="[a-z0-9]+(-[a-z0-9]+)*" required value={slug} />
          <p className="mt-2 text-xs text-slate-500">Usado para identificar a sua farmácia no sistema.</p>
        </div>
        <button className="w-full rounded-xl bg-emerald-700 px-5 py-3.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60" disabled={saving} type="submit">{saving ? "A configurar…" : "Criar espaço da farmácia"}</button>
      </form>
    </section>
  );
}
