import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase, supabaseConfigured } from "../lib/supabase";
import { UserContext } from "./UserContext";
import type { UserContextType, UserRole } from "./UserContext";
import { cacheOfflineProfile, readOfflineProfile } from "../lib/offlineSales";

const initialUser = {
  uid: null,
  email: null,
  displayName: null,
  role: null,
  tenantId: null,
  tenantName: null,
  brandColor: null,
  secondaryColor: null,
  logoPath: null,
  pharmacyPhotoPath: null,
  lojaId: null,
  lojaNome: null,
  isPlatformAdmin: false,
  mfaRequired: false,
  mfaNeedsEnrollment: false,
  mfaNeedsChallenge: false,
  loading: supabaseConfigured,
  needsOnboarding: false,
  profileError: null,
} satisfies Omit<UserContextType, "refreshProfile">;

const validRoles = new Set<UserRole>(["owner", "admin", "manager", "pharmacist", "cashier", "viewer"]);

function getRole(value: unknown): UserRole | null {
  return typeof value === "string" && validRoles.has(value as UserRole) ? value as UserRole : null;
}

async function getMfaAccess(required: boolean) {
  if (!required) return { mfaRequired: false, mfaNeedsEnrollment: false, mfaNeedsChallenge: false };
  const [factorsResult, assuranceResult] = await Promise.all([
    supabase.auth.mfa.listFactors(),
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
  ]);
  const hasVerifiedFactor = Boolean(factorsResult.data?.totp.some((factor) => factor.status === "verified"));
  return {
    mfaRequired: true,
    mfaNeedsEnrollment: factorsResult.error ? true : !hasVerifiedFactor,
    mfaNeedsChallenge: !factorsResult.error && hasVerifiedFactor && assuranceResult.data?.currentLevel !== "aal2",
  };
}

export function UserProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Omit<UserContextType, "refreshProfile">>(initialUser);
  const [authUser, setAuthUser] = useState<User | null>(null);

  const loadProfile = useCallback(async (currentUser: User | null) => {
    setAuthUser(currentUser);
    if (!currentUser) {
      setUser({ ...initialUser, loading: false });
      return;
    }

    const base = {
      ...initialUser,
      uid: currentUser.id,
      email: currentUser.email ?? null,
      displayName: typeof currentUser.user_metadata.display_name === "string"
        ? currentUser.user_metadata.display_name
        : currentUser.email?.split("@")[0] ?? null,
      loading: true,
    };
    setUser(base);

    if (!navigator.onLine) {
      const cached = await readOfflineProfile(currentUser.id).catch(() => null);
      if (!cached) {
        setUser({ ...base, loading: false, profileError: "Este dispositivo não tem um perfil Farmabis recente guardado para usar offline." });
        return;
      }
      if (cached.isPlatformAdmin || cached.role === "owner" || cached.role === "admin") {
        setUser({ ...base, loading: false, profileError: "Acesso offline está limitado a perfis operacionais sem privilégios administrativos." });
        return;
      }
      setUser({ ...base, ...cached, loading: false, needsOnboarding: !cached.tenantId && !cached.isPlatformAdmin, mfaNeedsEnrollment: false, mfaNeedsChallenge: false, profileError: null });
      return;
    }

    const { error: invitationError } = await supabase.rpc("accept_pending_membership");
    if (invitationError) {
      setUser({ ...base, loading: false, profileError: "Não foi possível ativar o acesso convidado. Confirme o e-mail e tente novamente." });
      return;
    }

    const [{ data: membership, error: membershipError }, { data: platformAdmin, error: platformError }] = await Promise.all([
      supabase.from("tenant_members").select("tenant_id, role, store_id, display_name")
        .eq("user_id", currentUser.id).eq("status", "active").maybeSingle(),
      supabase.from("platform_admins").select("user_id").eq("user_id", currentUser.id).maybeSingle(),
    ]);

    if (membershipError || platformError) {
      setUser({ ...base, loading: false, profileError: "Não foi possível carregar o perfil e a farmácia." });
      return;
    }

    if (!membership) {
      const isPlatformAdmin = Boolean(platformAdmin);
      const mfaAccess = await getMfaAccess(isPlatformAdmin);
      const next = { ...base, isPlatformAdmin, ...mfaAccess, loading: false, needsOnboarding: !platformAdmin };
      setUser(next);
      void cacheOfflineProfile({ ...next, savedAt: Date.now() }).catch(() => undefined);
      return;
    }

    const [{ data: tenant, error: tenantError }, { data: branding, error: brandingError }] = await Promise.all([
      supabase.from("tenants").select("display_name").eq("id", membership.tenant_id).maybeSingle(),
      supabase.from("tenant_branding").select("primary_color,secondary_color,logo_path,pharmacy_photo_path").eq("tenant_id", membership.tenant_id).maybeSingle(),
    ]);
    const { data: store } = membership.store_id
      ? await supabase.from("stores").select("name").eq("id", membership.store_id).maybeSingle()
      : { data: null };

    if (tenantError || brandingError || !tenant) {
      setUser({ ...base, tenantId: membership.tenant_id, loading: false, profileError: "Não foi possível carregar a configuração da farmácia." });
      return;
    }

    const role = getRole(membership.role);
    const isPlatformAdmin = Boolean(platformAdmin);
    const mfaAccess = await getMfaAccess(isPlatformAdmin || role === "owner" || role === "admin");

    const next = {
      ...base,
      displayName: membership.display_name || base.displayName,
      role,
      tenantId: membership.tenant_id,
      tenantName: tenant.display_name,
      brandColor: branding?.primary_color ?? null,
      secondaryColor: branding?.secondary_color ?? null,
      logoPath: branding?.logo_path ?? null,
      pharmacyPhotoPath: branding?.pharmacy_photo_path ?? null,
      lojaId: membership.store_id,
      lojaNome: store?.name ?? null,
      isPlatformAdmin,
      ...mfaAccess,
      loading: false,
    };
    setUser(next);
    void cacheOfflineProfile({
      uid: next.uid!, email: next.email, displayName: next.displayName, role: next.role,
      tenantId: next.tenantId, tenantName: next.tenantName, brandColor: next.brandColor,
      secondaryColor: next.secondaryColor, logoPath: next.logoPath, pharmacyPhotoPath: next.pharmacyPhotoPath,
      lojaId: next.lojaId, lojaNome: next.lojaNome, isPlatformAdmin: next.isPlatformAdmin,
      mfaRequired: next.mfaRequired, savedAt: Date.now(),
    }).catch(() => undefined);
  }, []);

  const refreshProfile = useCallback(async () => loadProfile(authUser), [authUser, loadProfile]);

  useEffect(() => {
    if (!supabaseConfigured) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      // Defer database reads until the auth callback releases the Supabase lock.
      window.setTimeout(() => void loadProfile(session?.user ?? null), 0);
    });
    return () => subscription.unsubscribe();
  }, [loadProfile]);

  return <UserContext.Provider value={{ ...user, refreshProfile }}>{children}</UserContext.Provider>;
}
