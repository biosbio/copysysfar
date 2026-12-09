import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { ImagePlus, Palette, Save } from "lucide-react";
import { useUser } from "../contexts/AuthContext";
import { useToast } from "../hooks/useToast";
import { supabase } from "../lib/supabase";

const bucket = "tenant-branding";
type Branding = { displayName: string; primaryColor: string; secondaryColor: string; logoPath: string | null; receiptFooter: string };
const defaults: Branding = { displayName: "", primaryColor: "#087f5b", secondaryColor: "#12332b", logoPath: null, receiptFooter: "" };

export default function TenantBrandingEditor({ tenantId, canEdit, onSaved }: { tenantId: string; canEdit: boolean; onSaved: () => void }) {
  const user = useUser();
  const { toast } = useToast();
  const [form, setForm] = useState<Branding>(defaults);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const previewUrl = useMemo(() => logoFile ? URL.createObjectURL(logoFile) : logoUrl, [logoFile, logoUrl]);

  useEffect(() => () => { if (logoFile && previewUrl?.startsWith("blob:")) URL.revokeObjectURL(previewUrl); }, [logoFile, previewUrl]);

  useEffect(() => {
    let active = true;
    void Promise.all([
      supabase.from("tenants").select("display_name").eq("id", tenantId).maybeSingle(),
      supabase.from("tenant_branding").select("primary_color,secondary_color,logo_path,receipt_footer").eq("tenant_id", tenantId).maybeSingle(),
    ]).then(async ([tenantResult, brandingResult]) => {
      if (!active) return;
      if (tenantResult.error || brandingResult.error || !tenantResult.data) {
        setLoadError(true); setLoading(false); return;
      }
      const branding = brandingResult.data;
      setForm({
        displayName: tenantResult.data.display_name,
        primaryColor: branding?.primary_color ?? defaults.primaryColor,
        secondaryColor: branding?.secondary_color ?? defaults.secondaryColor,
        logoPath: branding?.logo_path ?? null,
        receiptFooter: branding?.receipt_footer ?? "",
      });
      if (branding?.logo_path) {
        const { data } = await supabase.storage.from(bucket).createSignedUrl(branding.logo_path, 3600);
        if (active) setLogoUrl(data?.signedUrl ?? null);
      }
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [tenantId]);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canEdit || !user.uid || form.displayName.trim().length < 2) return;
    setSaving(true);
    let uploadedPath: string | null = null;
    if (logoFile) {
      const extension = logoFile.type === "image/png" ? "png" : logoFile.type === "image/webp" ? "webp" : "jpg";
      uploadedPath = `${tenantId}/branding/${crypto.randomUUID()}.${extension}`;
      const { error } = await supabase.storage.from(bucket).upload(uploadedPath, logoFile, { contentType: logoFile.type, cacheControl: "3600", upsert: false });
      if (error) {
        setSaving(false);
        toast("Logotipo não enviado", { description: "Use JPG, PNG ou WebP até 2 MB e confirme a ligação ao Storage.", variant: "error" });
        return;
      }
    }
    const result = await supabase.rpc("update_tenant_branding", {
      target_tenant: tenantId,
      new_display_name: form.displayName.trim(),
      new_primary_color: form.primaryColor,
      new_secondary_color: form.secondaryColor,
      new_receipt_footer: form.receiptFooter.trim() || null,
      new_logo_path: uploadedPath ?? form.logoPath,
    });
    if (result.error) {
      if (uploadedPath) await supabase.storage.from(bucket).remove([uploadedPath]);
      setSaving(false);
      toast("Marca não atualizada", { description: "Verifique se sua conta tem permissão de proprietário e tente novamente.", variant: "error" });
      return;
    }
    if (logoFile && form.logoPath) await supabase.storage.from(bucket).remove([form.logoPath]);
    setForm((current) => ({ ...current, logoPath: uploadedPath ?? current.logoPath }));
    setLogoFile(null);
    if (uploadedPath) {
      const { data } = await supabase.storage.from(bucket).createSignedUrl(uploadedPath, 3600);
      setLogoUrl(data?.signedUrl ?? null);
    }
    setSaving(false);
    await user.refreshProfile();
    toast("Identidade visual atualizada", { description: "Nome, cores e informações da farmácia foram salvos.", variant: "success" });
    onSaved();
  };

  return <section className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-7">
    <div className="flex items-center gap-3"><Palette className="text-emerald-800" size={21} /><div><h2 className="text-lg font-bold text-slate-950">Identidade visual</h2><p className="mt-1 text-sm text-slate-600">Personalize o nome e as cores da farmácia.</p></div></div>
    {loading ? <p className="mt-5 text-sm text-slate-500">Carregando identidade visual…</p> : loadError ? <p className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">Não foi possível carregar a identidade visual.</p> : <form className="mt-5 grid gap-5 md:grid-cols-2" onSubmit={(event) => void save(event)}>
      <label className="text-sm font-semibold text-slate-700 md:col-span-2">Nome apresentado no sistema<input className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3" disabled={!canEdit} maxLength={120} minLength={2} onChange={(event) => setForm((current) => ({ ...current, displayName: event.target.value }))} required value={form.displayName} /></label>
      <label className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-sm font-semibold text-slate-700">Cor principal<input aria-label="Cor principal" className="size-10 cursor-pointer rounded border-0 bg-transparent" disabled={!canEdit} onChange={(event) => setForm((current) => ({ ...current, primaryColor: event.target.value }))} type="color" value={form.primaryColor} /><code className="font-mono text-xs">{form.primaryColor}</code></label>
      <label className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-sm font-semibold text-slate-700">Cor secundária<input aria-label="Cor secundária" className="size-10 cursor-pointer rounded border-0 bg-transparent" disabled={!canEdit} onChange={(event) => setForm((current) => ({ ...current, secondaryColor: event.target.value }))} type="color" value={form.secondaryColor} /><code className="font-mono text-xs">{form.secondaryColor}</code></label>
      <label className="text-sm font-semibold text-slate-700 md:col-span-2">Rodapé de recibos (opcional)<textarea className="mt-2 min-h-20 w-full rounded-xl border border-slate-300 px-4 py-3" disabled={!canEdit} maxLength={300} onChange={(event) => setForm((current) => ({ ...current, receiptFooter: event.target.value }))} value={form.receiptFooter} /></label>
      <label className="text-sm font-semibold text-slate-700 md:col-span-2">Logotipo privado (JPG, PNG ou WebP, até 2 MB)
        <span className="mt-2 flex min-h-24 cursor-pointer items-center gap-4 rounded-2xl border-2 border-dashed border-slate-300 p-4 hover:border-emerald-700">{previewUrl ? <img alt="Pré-visualização do logotipo" className="size-16 rounded-xl object-contain" src={previewUrl} /> : <ImagePlus aria-hidden="true" size={22} />}<span className="text-sm text-slate-600">{logoFile?.name ?? (form.logoPath ? "Selecionar outro logotipo" : "Escolher imagem")}</span><input accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={!canEdit} onChange={(event) => { const file = event.target.files?.[0]; if (!file) return; if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024) { toast("Arquivo inválido", { description: "Selecione uma imagem JPG, PNG ou WebP até 2 MB.", variant: "error" }); return; } setLogoFile(file); }} type="file" /></span>
      </label>
      {canEdit && <button className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50 md:col-span-2 md:justify-self-start" disabled={saving} type="submit"><Save size={16} />{saving ? "Salvando…" : "Salvar identidade visual"}</button>}
    </form>}
  </section>;
}
