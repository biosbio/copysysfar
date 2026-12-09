import { useEffect, useMemo, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { ImagePlus, Palette, Save, Trash2 } from "lucide-react";
import { useUser } from "../contexts/AuthContext";
import { useToast } from "../hooks/useToast";
import { supabase } from "../lib/supabase";

const bucket = "tenant-branding";
type Branding = { displayName: string; primaryColor: string; secondaryColor: string; logoPath: string | null; pharmacyPhotoPath: string | null; receiptFooter: string };
const defaults: Branding = { displayName: "", primaryColor: "#087f5b", secondaryColor: "#12332b", logoPath: null, pharmacyPhotoPath: null, receiptFooter: "" };
const imageTypes = ["image/jpeg", "image/png", "image/webp"];
const imageLimit = 2 * 1024 * 1024;

function contrastOnWhite(hex: string) {
  const values = hex.slice(1).match(/.{2}/g)?.map((part) => Number.parseInt(part, 16) / 255);
  if (!values || values.length !== 3 || values.some((value) => Number.isNaN(value))) return 0;
  const linear = values.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  const luminance = linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
  return 1.05 / (luminance + 0.05);
}

function imageExtension(file: File) {
  return file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
}

export default function TenantBrandingEditor({ tenantId, canEdit, onSaved }: { tenantId: string; canEdit: boolean; onSaved: () => void }) {
  const user = useUser();
  const { toast } = useToast();
  const [form, setForm] = useState<Branding>(defaults);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [removeLogo, setRemoveLogo] = useState(false);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const logoPreview = useMemo(() => logoFile ? URL.createObjectURL(logoFile) : logoUrl, [logoFile, logoUrl]);
  const photoPreview = useMemo(() => photoFile ? URL.createObjectURL(photoFile) : photoUrl, [photoFile, photoUrl]);
  const primaryContrast = contrastOnWhite(form.primaryColor);

  useEffect(() => () => {
    if (logoFile && logoPreview?.startsWith("blob:")) URL.revokeObjectURL(logoPreview);
    if (photoFile && photoPreview?.startsWith("blob:")) URL.revokeObjectURL(photoPreview);
  }, [logoFile, logoPreview, photoFile, photoPreview]);

  useEffect(() => {
    let active = true;
    void Promise.all([
      supabase.from("tenants").select("display_name").eq("id", tenantId).maybeSingle(),
      supabase.from("tenant_branding").select("primary_color,secondary_color,logo_path,pharmacy_photo_path,receipt_footer").eq("tenant_id", tenantId).maybeSingle(),
    ]).then(async ([tenantResult, brandingResult]) => {
      if (!active) return;
      if (tenantResult.error || brandingResult.error || !tenantResult.data) {
        setLoadError(true); setLoading(false); return;
      }
      const branding = brandingResult.data;
      const nextForm = {
        displayName: tenantResult.data.display_name,
        primaryColor: branding?.primary_color ?? defaults.primaryColor,
        secondaryColor: branding?.secondary_color ?? defaults.secondaryColor,
        logoPath: branding?.logo_path ?? null,
        pharmacyPhotoPath: branding?.pharmacy_photo_path ?? null,
        receiptFooter: branding?.receipt_footer ?? "",
      };
      setForm(nextForm);
      const [logo, photo] = await Promise.all([
        nextForm.logoPath ? supabase.storage.from(bucket).createSignedUrl(nextForm.logoPath, 3600) : Promise.resolve({ data: null }),
        nextForm.pharmacyPhotoPath ? supabase.storage.from(bucket).createSignedUrl(nextForm.pharmacyPhotoPath, 3600) : Promise.resolve({ data: null }),
      ]);
      if (active) {
        setLogoUrl(logo.data?.signedUrl ?? null);
        setPhotoUrl(photo.data?.signedUrl ?? null);
        setLoading(false);
      }
    });
    return () => { active = false; };
  }, [tenantId]);

  const chooseImage = (event: ChangeEvent<HTMLInputElement>, kind: "logo" | "photo") => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!imageTypes.includes(file.type) || file.size > imageLimit) {
      toast("Arquivo inválido", { description: "Selecione uma imagem JPG, PNG ou WebP com até 2 MB.", variant: "error" });
      event.target.value = "";
      return;
    }
    if (kind === "logo") { setLogoFile(file); setRemoveLogo(false); }
    else { setPhotoFile(file); setRemovePhoto(false); }
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canEdit || !user.uid || form.displayName.trim().length < 2 || primaryContrast < 4.5) return;
    setSaving(true);
    const uploaded: string[] = [];
    const upload = async (file: File | null) => {
      if (!file) return null;
      const path = `${tenantId}/branding/${crypto.randomUUID()}.${imageExtension(file)}`;
      const result = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type, cacheControl: "3600", upsert: false });
      if (result.error) throw result.error;
      uploaded.push(path);
      return path;
    };
    let newLogo: string | null = null;
    let newPhoto: string | null = null;
    try {
      [newLogo, newPhoto] = await Promise.all([upload(logoFile), upload(photoFile)]);
      const logoPath = removeLogo ? null : newLogo ?? form.logoPath;
      const pharmacyPhotoPath = removePhoto ? null : newPhoto ?? form.pharmacyPhotoPath;
      const result = await supabase.rpc("update_tenant_branding", {
        target_tenant: tenantId,
        new_display_name: form.displayName.trim(),
        new_primary_color: form.primaryColor,
        new_secondary_color: form.secondaryColor,
        new_receipt_footer: form.receiptFooter.trim() || null,
        new_logo_path: logoPath,
        new_pharmacy_photo_path: pharmacyPhotoPath,
      });
      if (result.error) throw result.error;
      const oldPaths = [removeLogo || newLogo ? form.logoPath : null, removePhoto || newPhoto ? form.pharmacyPhotoPath : null].filter((path): path is string => Boolean(path));
      if (oldPaths.length) await supabase.storage.from(bucket).remove(oldPaths);
      setForm((current) => ({ ...current, logoPath, pharmacyPhotoPath }));
      setLogoFile(null); setPhotoFile(null); setRemoveLogo(false); setRemovePhoto(false);
      const [logo, photo] = await Promise.all([
        logoPath ? supabase.storage.from(bucket).createSignedUrl(logoPath, 3600) : Promise.resolve({ data: null }),
        pharmacyPhotoPath ? supabase.storage.from(bucket).createSignedUrl(pharmacyPhotoPath, 3600) : Promise.resolve({ data: null }),
      ]);
      setLogoUrl(logo.data?.signedUrl ?? null); setPhotoUrl(photo.data?.signedUrl ?? null);
      await user.refreshProfile();
      toast("Identidade visual atualizada", { description: "Nome, cores e imagens da farmácia foram salvos.", variant: "success" });
      onSaved();
    } catch {
      if (uploaded.length) await supabase.storage.from(bucket).remove(uploaded);
      toast("Marca não atualizada", { description: "Verifique a ligação ao Storage, o contraste da cor e a permissão de proprietário.", variant: "error" });
    } finally {
      setSaving(false);
    }
  };

  const imageField = (kind: "logo" | "photo", preview: string | null, file: File | null, remove: boolean) => {
    const isLogo = kind === "logo";
    const title = isLogo ? "Logótipo" : "Fotografia da farmácia";
    return <div className="text-sm font-semibold text-slate-700 md:col-span-2">
      <label>{title} privado (JPG, PNG ou WebP, até 2 MB)
        <span className="mt-2 flex min-h-24 cursor-pointer items-center gap-4 rounded-2xl border-2 border-dashed border-slate-300 p-4 hover:border-emerald-700">{preview && !remove ? <img alt={`Pré-visualização: ${title}`} className={isLogo ? "size-16 rounded-xl object-contain" : "h-20 w-32 rounded-xl object-cover"} src={preview} /> : <ImagePlus aria-hidden="true" size={22} />}<span className="text-sm text-slate-600">{file?.name ?? (remove ? "Imagem será removida" : preview ? "Selecionar outra imagem" : "Escolher imagem")}</span><input accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={!canEdit} onChange={(event) => chooseImage(event, kind)} type="file" /></span>
      </label>
      {canEdit && (isLogo ? form.logoPath : form.pharmacyPhotoPath) && <button className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-red-700" onClick={() => isLogo ? setRemoveLogo((value) => !value) : setRemovePhoto((value) => !value)} type="button"><Trash2 size={13} />{remove ? "Manter imagem" : "Remover imagem"}</button>}
    </div>;
  };

  return <section className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-7">
    <div className="flex items-center gap-3"><Palette className="text-emerald-800" size={21} /><div><h2 className="text-lg font-bold text-slate-950">Identidade visual</h2><p className="mt-1 text-sm text-slate-600">Personalize o nome, as cores e as imagens da farmácia.</p></div></div>
    {loading ? <p className="mt-5 text-sm text-slate-500">Carregando identidade visual…</p> : loadError ? <p className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">Não foi possível carregar a identidade visual.</p> : <form className="mt-5 grid gap-5 md:grid-cols-2" onSubmit={(event) => void save(event)}>
      <label className="text-sm font-semibold text-slate-700 md:col-span-2">Nome apresentado no sistema<input className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3" disabled={!canEdit} maxLength={120} minLength={2} onChange={(event) => setForm((current) => ({ ...current, displayName: event.target.value }))} required value={form.displayName} /></label>
      <label className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-sm font-semibold text-slate-700">Cor principal<input aria-label="Cor principal" className="size-10 cursor-pointer rounded border-0 bg-transparent" disabled={!canEdit} onChange={(event) => setForm((current) => ({ ...current, primaryColor: event.target.value }))} type="color" value={form.primaryColor} /><code className="font-mono text-xs">{form.primaryColor}</code></label>
      <label className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-sm font-semibold text-slate-700">Cor secundária<input aria-label="Cor secundária" className="size-10 cursor-pointer rounded border-0 bg-transparent" disabled={!canEdit} onChange={(event) => setForm((current) => ({ ...current, secondaryColor: event.target.value }))} type="color" value={form.secondaryColor} /><code className="font-mono text-xs">{form.secondaryColor}</code></label>
      <p className={`text-xs md:col-span-2 ${primaryContrast >= 4.5 ? "text-slate-500" : "font-semibold text-red-700"}`}>Contraste da cor principal com texto branco: {primaryContrast.toFixed(2)}:1. {primaryContrast >= 4.5 ? "Conforme WCAG AA." : "Escolha uma cor mais escura para atingir pelo menos 4,5:1."}</p>
      <label className="text-sm font-semibold text-slate-700 md:col-span-2">Rodapé de recibos (opcional)<textarea className="mt-2 min-h-20 w-full rounded-xl border border-slate-300 px-4 py-3" disabled={!canEdit} maxLength={300} onChange={(event) => setForm((current) => ({ ...current, receiptFooter: event.target.value }))} value={form.receiptFooter} /></label>
      {imageField("logo", logoPreview, logoFile, removeLogo)}
      {imageField("photo", photoPreview, photoFile, removePhoto)}
      {canEdit && <button className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50 md:col-span-2 md:justify-self-start" disabled={saving || primaryContrast < 4.5} type="submit"><Save size={16} />{saving ? "Salvando…" : "Salvar identidade visual"}</button>}
    </form>}
  </section>;
}
