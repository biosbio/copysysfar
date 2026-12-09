import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Building2, LoaderCircle, Save, Shield, Store, Users } from "lucide-react";
import { useUser } from "../contexts/AuthContext";
import { useToast } from "../hooks/useToast";
import { supabase } from "../lib/supabase";
import type { UserRole } from "../contexts/UserContext";
import TenantBrandingEditor from "../components/TenantBrandingEditor";
import TenantDataExport from "../components/TenantDataExport";

type Tenant = { id: string; display_name: string; slug: string };
type StoreRecord = { id: string; name: string; code: string; tax_id: string | null; is_active: boolean };
type Member = { user_id: string; email: string; display_name: string; role: UserRole; store_id: string | null; status: string };

const assignableRoles: { value: Exclude<UserRole, "owner">; label: string }[] = [
  { value: "admin", label: "Administrador da loja" },
  { value: "manager", label: "Gerente" },
  { value: "pharmacist", label: "Farmacêutico" },
  { value: "cashier", label: "Vendedor / caixa" },
  { value: "viewer", label: "Somente leitura" },
];

const fieldClass = "w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10";
const buttonClass = "inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60";

function toSlug(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50);
}

function StoreEditor({ store, tenantId, canEdit, onSaved }: {
  store: StoreRecord;
  tenantId: string;
  canEdit: boolean;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [name, setName] = useState(store.name);
  const [taxId, setTaxId] = useState(store.tax_id ?? "");
  const [active, setActive] = useState(store.is_active);
  const [saving, setSaving] = useState(false);
  const changed = name.trim() !== store.name || (taxId.trim() || null) !== store.tax_id || active !== store.is_active;

  const save = async () => {
    if (!name.trim()) return;
    setSaving(true);
    const { data, error } = await supabase.from("stores").update({
      name: name.trim(), tax_id: taxId.trim() || null, is_active: active, updated_at: new Date().toISOString(),
    }).eq("id", store.id).eq("tenant_id", tenantId).select("id").maybeSingle();
    setSaving(false);
    if (error || !data) {
      toast("Alteração não salva", { description: "A sua função não permite alterar esta loja.", variant: "error" });
      return;
    }
    toast("Loja atualizada", { description: name.trim(), variant: "success" });
    onSaved();
  };

  return (
    <article className="rounded-2xl border border-slate-200 p-4 sm:p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold text-slate-700">Nome da loja<input className={`${fieldClass} mt-2`} disabled={!canEdit} maxLength={120} onChange={(event) => setName(event.target.value)} value={name} /></label>
        <label className="text-sm font-semibold text-slate-700">Identificação fiscal<input className={`${fieldClass} mt-2`} disabled={!canEdit} maxLength={80} onChange={(event) => setTaxId(event.target.value)} placeholder="Opcional" value={taxId} /></label>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-500">Código: <span className="font-mono">{store.code}</span></div>
        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2 text-sm text-slate-700"><input checked={active} disabled={!canEdit} onChange={(event) => setActive(event.target.checked)} type="checkbox" />Ativa</label>
          {canEdit && <button className={buttonClass} disabled={!changed || saving} onClick={() => void save()} type="button"><Save size={16} />{saving ? "Salvando…" : "Salvar alterações"}</button>}
        </div>
      </div>
    </article>
  );
}

export default function Gestao() {
  const user = useUser();
  const { toast } = useToast();
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [selectedTenantId, setSelectedTenantId] = useState(user.tenantId ?? "");
  const [stores, setStores] = useState<StoreRecord[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [loadedTenantId, setLoadedTenantId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [pharmacyName, setPharmacyName] = useState("");
  const [pharmacySlug, setPharmacySlug] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [creatingTenant, setCreatingTenant] = useState(false);
  const [storeName, setStoreName] = useState("");
  const [storeTaxId, setStoreTaxId] = useState("");
  const [creatingStore, setCreatingStore] = useState(false);
  const [memberEmail, setMemberEmail] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [memberStoreId, setMemberStoreId] = useState("");
  const [memberRole, setMemberRole] = useState<Exclude<UserRole, "owner">>("admin");
  const [linkingMember, setLinkingMember] = useState(false);
  const [invitingMember, setInvitingMember] = useState(false);

  const canManageTenant = user.isPlatformAdmin || user.role === "owner" || user.role === "admin";
  const availableTenants = useMemo(() => user.isPlatformAdmin
    ? tenants
    : user.tenantId ? [{ id: user.tenantId, display_name: user.tenantName ?? "Farmácia", slug: "" }] : [],
  [tenants, user.isPlatformAdmin, user.tenantId, user.tenantName]);
  const selectedTenant = availableTenants.find((tenant) => tenant.id === selectedTenantId) ?? null;
  const storesById = useMemo(() => new Map(stores.map((store) => [store.id, store.name])), [stores]);
  const isLoading = Boolean(selectedTenantId && selectedTenantId !== loadedTenantId);

  const reloadTenantData = useCallback(() => setRefreshKey((current) => current + 1), []);

  useEffect(() => {
    if (!user.isPlatformAdmin) return;
    let active = true;
    void supabase.from("tenants").select("id,display_name,slug").order("display_name").then(({ data, error }) => {
      if (!active) return;
      setTenants(data ?? []);
      if (error) setLoadError(true);
      if (data?.length) setSelectedTenantId((current) => current || data[0].id);
    });
    return () => { active = false; };
  }, [user.isPlatformAdmin, refreshKey]);

  useEffect(() => {
    if (!selectedTenantId || !canManageTenant) return;
    let active = true;
    void Promise.all([
      supabase.from("stores").select("id,name,code,tax_id,is_active").eq("tenant_id", selectedTenantId).order("name"),
      supabase.rpc("list_tenant_members", { target_tenant: selectedTenantId }),
    ]).then(([storeResult, memberResult]) => {
      if (!active) return;
      setStores(storeResult.data ?? []);
      setMembers((memberResult.data ?? []) as Member[]);
      setLoadError(Boolean(storeResult.error || memberResult.error));
      setLoadedTenantId(selectedTenantId);
      setMemberStoreId((current) => storeResult.data?.some((store) => store.id === current)
        ? current
        : storeResult.data?.[0]?.id ?? "");
    });
    return () => { active = false; };
  }, [selectedTenantId, canManageTenant, refreshKey]);

  const handlePharmacyName = (value: string) => {
    setPharmacyName(value);
    setPharmacySlug(toSlug(value));
  };

  const createTenant = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreatingTenant(true);
    const { data, error } = await supabase.rpc("platform_create_tenant", {
      tenant_slug: pharmacySlug, pharmacy_name: pharmacyName.trim(), owner_email: ownerEmail.trim(),
    });
    setCreatingTenant(false);
    if (error || !data) {
      const message = error?.message.toLowerCase().includes("not registered")
        ? "O responsável precisa ter uma conta cadastrada antes de criar a farmácia."
        : error?.message.toLowerCase().includes("already belongs")
          ? "Esse responsável já está vinculado a outra farmácia."
          : error?.code === "23505" ? "Este identificador já está em uso." : "Não foi possível criar a farmácia.";
      toast("Farmácia não criada", { description: message, variant: "error" });
      return;
    }
    setSelectedTenantId(data);
    setPharmacyName(""); setPharmacySlug(""); setOwnerEmail("");
    toast("Farmácia criada", { description: "A loja principal e o acesso do responsável foram criados.", variant: "success" });
    reloadTenantData();
  };

  const createStore = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedTenantId) return;
    setCreatingStore(true);
    const { error } = await supabase.from("stores").insert({
      tenant_id: selectedTenantId,
      code: toSlug(storeName) || `loja-${crypto.randomUUID().slice(0, 8)}`,
      name: storeName.trim(),
      tax_id: storeTaxId.trim() || null,
    });
    setCreatingStore(false);
    if (error) {
      toast("Loja não criada", { description: "Verifique se o nome/código não está repetido e se a sua função pode criar lojas.", variant: "error" });
      return;
    }
    setStoreName(""); setStoreTaxId("");
    toast("Loja criada", { description: "A unidade já está vinculada à farmácia.", variant: "success" });
    reloadTenantData();
  };

  const linkMember = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedTenantId || !memberStoreId) return;
    setLinkingMember(true);
    const { error } = await supabase.rpc("link_tenant_member", {
      target_tenant: selectedTenantId,
      target_store: memberStoreId,
      member_email: memberEmail.trim(),
      member_role: memberRole,
    });
    setLinkingMember(false);
    if (error) {
      const message = error.message.toLowerCase().includes("no registered account")
        ? "Esse email ainda não tem conta no sistema. O acesso só pode ser vinculado depois do cadastro no Auth."
        : error.message.toLowerCase().includes("another pharmacy")
          ? "Esse usuário já pertence a outra farmácia."
          : error.message.toLowerCase().includes("owner role")
            ? "A conta proprietária não pode ser substituída por aqui."
            : "Não foi possível vincular a conta. Confira a farmácia, a loja e o email.";
      toast("Acesso não vinculado", { description: message, variant: "error" });
      return;
    }
    setMemberEmail("");
    toast("Acesso vinculado", { description: `${memberEmail.trim()} agora tem acesso à loja selecionada.`, variant: "success" });
    reloadTenantData();
  };

  const inviteMember = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedTenantId || !memberStoreId) return;
    setInvitingMember(true);
    const { data, error } = await supabase.functions.invoke("invite-member", {
      body: { tenant_id: selectedTenantId, store_id: memberStoreId, email: inviteEmail.trim(), role: memberRole },
    });
    setInvitingMember(false);
    if (error || !data?.invited) {
      toast("Convite não enviado", { description: data?.error ?? error?.message ?? "Confirme a configuração do serviço de convites.", variant: "error" });
      return;
    }
    setInviteEmail("");
    toast("Convite enviado", { description: "A pessoa receberá um link para confirmar o email e ativar o acesso.", variant: "success" });
    reloadTenantData();
  };

  const changeMemberStatus = async (member: Member) => {
    const nextStatus = member.status === "suspended" ? "active" : "suspended";
    const reason = window.prompt(member.status === "invited" ? "Motivo para revogar este convite:" : nextStatus === "suspended" ? "Motivo para suspender este acesso:" : "Motivo para reativar este acesso:");
    if (!reason?.trim()) return;
    const { error } = await supabase.rpc("set_tenant_member_status", {
      target_tenant: selectedTenantId, target_user: member.user_id, new_status: nextStatus, change_reason: reason.trim(),
    });
    if (error) {
      toast("Acesso não alterado", { description: error.message.includes("owner") ? "A conta proprietária não pode ser suspensa por aqui." : "Verifique a permissão e tente novamente.", variant: "error" });
      return;
    }
    toast(nextStatus === "suspended" ? "Acesso suspenso" : "Acesso reativado", { description: member.email, variant: "success" });
    reloadTenantData();
  };

  const canCreateStore = user.isPlatformAdmin || user.role === "owner";
  const canLinkMembers = user.isPlatformAdmin || user.role === "owner" || user.role === "admin";

  if (!canManageTenant) return <p className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">Apenas o administrador geral, proprietários e administradores podem gerir acessos.</p>;

  return (
    <div className="space-y-7">
      <header>
        <p className="text-sm font-semibold text-emerald-700">{user.isPlatformAdmin ? "Administração da plataforma" : "Administração da farmácia"}</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">{user.isPlatformAdmin ? "Admin Geral" : "Gestão de lojas e acessos"}</h1>
        <p className="mt-2 max-w-3xl text-slate-600">Crie lojas, atualize os dados e associe cada conta à unidade e ao papel corretos.</p>
      </header>

      {user.isPlatformAdmin && (
        <section className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-7">
          <div className="flex items-center gap-3"><Building2 className="text-emerald-800" size={22} /><h2 className="text-lg font-bold">Criar farmácia cliente</h2></div>
          <p className="mt-2 text-sm text-slate-600">O responsável precisa ter uma conta existente. A criação gera a loja principal e o perfil de proprietário.</p>
          <form className="mt-5 grid gap-4 md:grid-cols-3" onSubmit={(event) => void createTenant(event)}>
            <input className={fieldClass} maxLength={120} onChange={(event) => handlePharmacyName(event.target.value)} placeholder="Nome da farmácia" required value={pharmacyName} />
            <input className={fieldClass} maxLength={50} minLength={3} onChange={(event) => setPharmacySlug(toSlug(event.target.value))} pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="Identificador" required value={pharmacySlug} />
            <input className={fieldClass} onChange={(event) => setOwnerEmail(event.target.value)} placeholder="Email do responsável já cadastrado" required type="email" value={ownerEmail} />
            <button className={buttonClass} disabled={creatingTenant} type="submit"><Building2 size={16} />{creatingTenant ? "Criando…" : "Criar farmácia"}</button>
          </form>
        </section>
      )}

      {user.isPlatformAdmin && (
        <label className="block max-w-xl text-sm font-semibold text-slate-700">Farmácia selecionada
          <select className={`${fieldClass} mt-2`} onChange={(event) => setSelectedTenantId(event.target.value)} value={selectedTenantId}>
            <option value="">Selecione uma farmácia</option>
            {tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.display_name} · {tenant.slug}</option>)}
          </select>
        </label>
      )}

      {selectedTenant && (
        <>
          <TenantBrandingEditor canEdit={user.isPlatformAdmin || user.role === "owner"} onSaved={reloadTenantData} tenantId={selectedTenant.id} />
          <TenantDataExport allowed={user.isPlatformAdmin || user.role === "owner"} tenantId={selectedTenant.id} tenantSlug={selectedTenant.slug} />
          <section className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-7">
            <div className="flex items-center gap-3"><Store className="text-emerald-800" size={22} /><h2 className="text-lg font-bold">Lojas de {selectedTenant.display_name}</h2></div>
            {canCreateStore && <form className="mt-5 grid gap-4 md:grid-cols-[1fr_1fr_auto]" onSubmit={(event) => void createStore(event)}>
              <input className={fieldClass} maxLength={120} onChange={(event) => setStoreName(event.target.value)} placeholder="Nome da nova loja" required value={storeName} />
              <input className={fieldClass} maxLength={80} onChange={(event) => setStoreTaxId(event.target.value)} placeholder="Identificação fiscal (opcional)" value={storeTaxId} />
              <button className={buttonClass} disabled={creatingStore} type="submit"><Store size={16} />{creatingStore ? "Criando…" : "Criar loja"}</button>
            </form>}
            {isLoading ? <p className="mt-5 flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="animate-spin" size={16} />Carregando lojas e acessos…</p> : loadError ? (
              <p className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">Não foi possível carregar todos os dados. Confirme suas permissões e atualize a página.</p>
            ) : <div className="mt-5 space-y-4">
              {stores.map((store) => {
                const canEdit = user.isPlatformAdmin || user.role === "owner" || (user.role === "admin" && (!user.lojaId || user.lojaId === store.id));
                return <StoreEditor key={store.id} canEdit={canEdit} onSaved={reloadTenantData} store={store} tenantId={selectedTenant.id} />;
              })}
              {!stores.length && <p className="text-sm text-slate-600">Esta farmácia ainda não tem lojas.</p>}
            </div>}
          </section>

          {canLinkMembers && stores.length > 0 && (
            <section className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-7">
              <div className="flex items-center gap-3"><Users className="text-emerald-800" size={22} /><h2 className="text-lg font-bold">Acessos e responsáveis por loja</h2></div>
              <p className="mt-2 text-sm text-slate-600">Vincule uma conta existente ou envie um convite. O papel e a loja são definidos pela gestão.</p>
              <form className="mt-5 grid gap-4 md:grid-cols-3" onSubmit={(event) => void linkMember(event)}>
                <input className={fieldClass} onChange={(event) => setMemberEmail(event.target.value)} placeholder="Email da conta existente" required type="email" value={memberEmail} />
                <select className={fieldClass} onChange={(event) => setMemberStoreId(event.target.value)} required value={memberStoreId}>
                  <option value="">Selecione a loja</option>
                  {stores.map((store) => <option disabled={!store.is_active} key={store.id} value={store.id}>{store.name}{store.is_active ? "" : " (inativa)"}</option>)}
                </select>
                <select className={fieldClass} onChange={(event) => setMemberRole(event.target.value as Exclude<UserRole, "owner">)} value={memberRole}>
                  {assignableRoles.map((role) => <option key={role.value} value={role.value}>{role.label}</option>)}
                </select>
                <button className={buttonClass} disabled={linkingMember} type="submit"><Shield size={16} />{linkingMember ? "Vinculando…" : "Vincular acesso"}</button>
              </form>
              <form className="mt-4 grid gap-4 border-t border-slate-100 pt-4 md:grid-cols-3" onSubmit={(event) => void inviteMember(event)}>
                <label className="text-xs font-semibold text-slate-600 md:col-span-3">Convidar um novo endereço de email
                  <input className={`${fieldClass} mt-2`} onChange={(event) => setInviteEmail(event.target.value)} placeholder="novo@farmacia.com" required type="email" value={inviteEmail} />
                </label>
                <button className={buttonClass} disabled={invitingMember || !memberStoreId} type="submit"><Users size={16} />{invitingMember ? "Enviando convite…" : "Enviar convite"}</button>
                <p className="self-center text-xs leading-5 text-slate-500 md:col-span-2">O link é enviado pelo Supabase Auth. Configure o email SMTP e publique a função `invite-member` antes de usar fora do ambiente local.</p>
              </form>
              {isLoading ? null : <div className="mt-6 divide-y divide-slate-100 border-t border-slate-100">
                {members.map((member) => (
                  <div className="grid gap-2 py-4 sm:grid-cols-[1fr_auto_auto_auto] sm:items-center" key={member.user_id}>
                    <div><p className="text-sm font-semibold text-slate-900">{member.display_name || member.email}</p><p className="text-xs text-slate-500">{member.email}</p></div>
                    <span className="text-sm capitalize text-slate-700">{member.role === "admin" ? "Administrador" : member.role}</span>
                    <span className="text-sm text-slate-600">{member.store_id ? storesById.get(member.store_id) ?? "Loja não encontrada" : "Todas as lojas"}</span>
                    <div className="flex items-center gap-2"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${member.status === "active" ? "bg-emerald-50 text-emerald-800" : member.status === "invited" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-700"}`}>{member.status === "active" ? "Ativo" : member.status === "invited" ? "Convite pendente" : "Suspenso"}</span><button className="text-xs font-semibold text-emerald-800 underline" onClick={() => void changeMemberStatus(member)} type="button">{member.status === "suspended" ? "Reativar" : member.status === "invited" ? "Revogar convite" : "Suspender"}</button></div>
                  </div>
                ))}
              </div>}
            </section>
          )}
        </>
      )}

      {!selectedTenantId && user.isPlatformAdmin && tenants.length === 0 && <p className="rounded-2xl bg-slate-100 p-5 text-sm text-slate-600">Ainda não há farmácias cadastradas.</p>}
      {selectedTenant && <Link className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-800 hover:underline" to="/app/loja">Ver a página de lojas <ArrowRight size={15} /></Link>}
    </div>
  );
}
