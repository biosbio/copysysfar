import { useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Store } from "lucide-react";
import { useUser } from "../contexts/AuthContext";
import { useToast } from "../hooks/useToast";
import { supabase } from "../lib/supabase";

function toStoreCode(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
}

export default function CadastroLoja() {
  const { role, tenantId } = useUser();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [nome, setNome] = useState("");
  const [taxId, setTaxId] = useState("");
  const [saving, setSaving] = useState(false);

  if (role !== "owner" && role !== "admin" && role !== "manager") return <p className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">Apenas responsáveis e gerentes podem cadastrar lojas.</p>;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!tenantId) {
      toast("Farmácia não identificada", { description: "Saia e entre novamente para carregar o perfil da farmácia.", variant: "error" });
      return;
    }

    setSaving(true);
    const name = nome.trim();
    const code = toStoreCode(name) || `loja-${crypto.randomUUID().slice(0, 8)}`;
    let error: { code: string } | null = null;
    try {
      ({ error } = await supabase.from("stores").insert({
        tenant_id: tenantId,
        code,
        name,
        tax_id: taxId.trim() || null,
      }));
    } catch {
      setSaving(false);
      toast("Cadastro não concluído", { description: "Não foi possível ligar ao servidor. Verifique a ligação e tente novamente.", variant: "error" });
      return;
    }
    setSaving(false);

    if (error) {
      const message = error.code === "23505"
        ? "Já existe uma loja com um nome semelhante nesta farmácia. Altere o nome e tente novamente."
        : error.code === "42501"
          ? "A sua conta não tem permissão para cadastrar lojas."
          : "Não foi possível salvar a loja. Verifique a ligação e tente novamente.";
      toast("Cadastro não concluído", { description: message, variant: "error" });
      return;
    }

    toast("Loja cadastrada", { description: `${name} foi adicionada à farmácia.`, variant: "success" });
    navigate("/app/loja");
  };

  return (
    <section className="max-w-2xl rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-800"><Store aria-hidden="true" size={22} /></span>
      <h1 className="mt-5 text-2xl font-bold tracking-tight text-slate-950">Cadastrar loja</h1>
      <p className="mt-2 text-sm leading-6 text-slate-600">A nova unidade ficará disponível para os membros desta farmácia.</p>
      <form className="mt-6 space-y-5" onSubmit={handleSubmit}>
        <div>
          <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="store-name">Nome da loja</label>
          <input className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10" id="store-name" maxLength={120} onChange={(event) => setNome(event.target.value)} placeholder="Ex.: Farmacia Bios Centro" required value={nome} />
        </div>
        <div>
          <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="store-tax-id">Identificação fiscal (opcional)</label>
          <input className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10" id="store-tax-id" maxLength={80} onChange={(event) => setTaxId(event.target.value)} placeholder="Número fiscal da unidade" value={taxId} />
        </div>
        <button className="rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60" disabled={saving} type="submit">{saving ? "Salvando…" : "Salvar loja"}</button>
      </form>
    </section>
  );
}
