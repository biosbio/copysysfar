import { useEffect, useState } from "react";
import { ArrowRight, Store } from "lucide-react";
import { Link } from "react-router-dom";
import { useUser } from "../contexts/AuthContext";
import { supabase } from "../lib/supabase";

type StoreRecord = { id: string; name: string; code: string; tax_id: string | null };

export default function Loja() {
  const { role, tenantId } = useUser();
  const canManage = role === "owner" || role === "admin" || role === "manager";
  const [stores, setStores] = useState<StoreRecord[]>([]);
  const [loadedTenantId, setLoadedTenantId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const loading = Boolean(tenantId && tenantId !== loadedTenantId);

  useEffect(() => {
    let active = true;
    if (!tenantId) return () => { active = false; };

    void supabase.from("stores").select("id,name,code,tax_id").eq("tenant_id", tenantId)
      .order("name").then(({ data, error }) => {
        if (!active) return;
        setStores(data ?? []);
        setLoadError(Boolean(error));
        setLoadedTenantId(tenantId);
      });

    return () => { active = false; };
  }, [tenantId]);

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-semibold text-emerald-700">Operação</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">{canManage ? "Lojas" : "Minha loja"}</h1>
        <p className="mt-2 text-slate-600">Gerencie as unidades vinculadas à sua conta.</p>
      </header>
      <section className="rounded-3xl border border-slate-200 bg-white p-7">
        {loading ? <p className="text-sm text-slate-600">Carregando lojas…</p> : loadError ? (
          <p className="text-sm text-red-700">Não foi possível carregar as lojas. Atualize a página e tente novamente.</p>
        ) : stores.length ? (
          <div className="space-y-4">
            {stores.map((store) => (
              <article className="flex items-start gap-4 rounded-2xl border border-slate-200 p-4" key={store.id}>
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-800"><Store aria-hidden="true" size={20} /></span>
                <div>
                  <h2 className="font-bold text-slate-950">{store.name}</h2>
                  <p className="mt-1 text-sm text-slate-600">Código: {store.code}{store.tax_id ? ` · ID fiscal: ${store.tax_id}` : ""}</p>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <>
            <div className="flex size-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-800"><Store aria-hidden="true" size={22} /></div>
            <h2 className="mt-5 text-lg font-bold text-slate-950">Nenhuma loja cadastrada</h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-slate-600">Cadastre a primeira unidade da farmácia para começar.</p>
          </>
        )}
        {canManage && !loading && !loadError && (
          <Link className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-800" to="/app/lojas/nova">
            {stores.length ? "Cadastrar outra loja" : "Cadastrar loja"} <ArrowRight aria-hidden="true" size={16} />
          </Link>
        )}
      </section>
    </div>
  );
}
