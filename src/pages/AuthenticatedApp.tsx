import { useEffect, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { Box, LayoutDashboard, LogOut, Package, ReceiptText, ScrollText, Shield, Store, UserRound, ChartNoAxesCombined, ShoppingCart, CircleDollarSign } from "lucide-react";
import { useUser } from "../contexts/AuthContext";
import { UserProvider } from "../contexts/UserProvider";
import { ToastProvider } from "../contexts/ToastProvider";
import { useToast } from "../hooks/useToast";
import { supabase } from "../lib/supabase";
import Dashboard from "./Dashboard";
import PDV from "./PDV";
import Loja from "./Loja";
import Perfil from "./Perfil";
import CadastroLoja from "./CadastroLoja";
import CadastroProduto from "./CadastroProduto";
import Onboarding from "./Onboarding";
import Gestao from "./Gestao";
import Vendas from "./Vendas";
import Relatorios from "./Relatorios";
import Auditoria from "./Auditoria";
import Compras from "./Compras";
import Caixa from "./Caixa";

const baseNavItems = [
  { to: "/app", label: "Painel", icon: LayoutDashboard, end: true },
  { to: "/app/loja", label: "Lojas", icon: Store },
  { to: "/app/produtos", label: "Produtos", icon: Package },
  { to: "/app/pdv", label: "PDV", icon: Box },
  { to: "/app/perfil", label: "Perfil", icon: UserRound },
];

function ProtectedLayout({ children }: { children: ReactNode }) {
  const user = useUser();
  const location = useLocation();
  const { toast } = useToast();
  const [signingOut, setSigningOut] = useState(false);
  const [tenantLogo, setTenantLogo] = useState<{ path: string; url: string } | null>(null);
  const [tenantPhoto, setTenantPhoto] = useState<{ path: string; url: string } | null>(null);
  const tenantLogoUrl = user.logoPath && tenantLogo?.path === user.logoPath ? tenantLogo.url : null;
  useEffect(() => {
    let active = true;
    const logoPath = user.logoPath;
    if (!logoPath) return () => { active = false; };
    void supabase.storage.from("tenant-branding").createSignedUrl(logoPath, 3600).then(({ data }) => {
      if (active && data?.signedUrl) setTenantLogo({ path: logoPath, url: data.signedUrl });
    });
    return () => { active = false; };
  }, [user.logoPath]);
  useEffect(() => {
    let active = true;
    const photoPath = user.pharmacyPhotoPath;
    if (!photoPath) return () => { active = false; };
    void supabase.storage.from("tenant-branding").createSignedUrl(photoPath, 3600).then(({ data }) => {
      if (active && data?.signedUrl) setTenantPhoto({ path: photoPath, url: data.signedUrl });
    });
    return () => { active = false; };
  }, [user.pharmacyPhotoPath]);
  const navItems = [
    ...baseNavItems,
    ...(user.role && ["owner", "admin", "manager", "pharmacist", "cashier"].includes(user.role)
      ? [{ to: "/app/vendas", label: "Vendas", icon: ReceiptText, end: false }]
      : []),
    ...(user.role && ["owner", "admin", "manager"].includes(user.role)
      ? [{ to: "/app/relatorios", label: "Relatórios", icon: ChartNoAxesCombined, end: false }]
      : []),
    ...(user.role && ["owner", "admin", "manager"].includes(user.role)
      ? [{ to: "/app/compras", label: "Compras", icon: ShoppingCart, end: false }]
      : []),
    ...(user.role && ["owner", "admin", "manager", "cashier"].includes(user.role)
      ? [{ to: "/app/caixa", label: "Caixa", icon: CircleDollarSign, end: false }]
      : []),
    ...(user.role === "owner" || user.isPlatformAdmin
      ? [{ to: "/app/auditoria", label: "Auditoria", icon: ScrollText, end: false }]
      : []),
    ...(user.isPlatformAdmin
      ? [{ to: "/app/gestao", label: "Admin Geral", icon: Shield, end: false }]
      : user.role === "owner" || user.role === "admin"
        ? [{ to: "/app/gestao", label: "Gestão", icon: Shield, end: false }]
        : []),
  ];

  if (user.loading) return <div className="grid min-h-screen place-items-center text-sm text-slate-500">Carregando sua conta…</div>;
  if (!user.uid) return <Navigate replace state={{ from: location }} to="/login" />;
  if (user.profileError) return <main className="grid min-h-screen place-items-center p-6"><div className="max-w-md rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-950"><p>{user.profileError}</p><button className="mt-4 font-bold underline" onClick={() => void user.refreshProfile()} type="button">Tentar novamente</button></div></main>;
  if (user.needsOnboarding && location.pathname !== "/app/onboarding") return <Navigate replace to="/app/onboarding" />;
  if (user.mfaRequired && (user.mfaNeedsEnrollment || user.mfaNeedsChallenge) && location.pathname !== "/app/perfil") {
    return <Navigate replace state={{ from: location }} to="/app/perfil?seguranca=mfa" />;
  }
  if (user.tenantId && location.pathname === "/app/onboarding") return <Navigate replace to="/app" />;

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    } catch {
      toast("Não foi possível sair agora", { variant: "error" });
      setSigningOut(false);
    }
  };

  return (
    <div className="tenant-theme min-h-screen bg-slate-50 text-slate-900" style={{ "--tenant-primary": user.brandColor ?? "#087f5b", "--tenant-secondary": user.secondaryColor ?? "#12332b" } as CSSProperties}>
      <header className="border-b bg-white" style={{ borderBottomColor: user.secondaryColor ?? undefined }}>
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-5 py-4 sm:px-8 md:flex-row md:items-center md:justify-between">
          <Link className="inline-flex items-center gap-2 text-lg font-extrabold tracking-tight" style={{ color: user.brandColor ?? undefined }} to="/">{tenantLogoUrl && <img alt="" className="size-9 rounded-lg object-contain" src={tenantLogoUrl} />}<span>{user.tenantName || "FARMABIS"}</span></Link>
          <nav aria-label="Navegação do sistema" className="flex flex-wrap gap-1">
            {navItems.map(({ to, label, icon: Icon, end }) => {
              const active = end ? location.pathname === to : location.pathname.startsWith(to);
              return <Link className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium ${active ? "bg-emerald-50 text-emerald-800" : "text-slate-600 hover:bg-slate-100"}`} key={to} style={active && user.brandColor ? { color: user.brandColor } : undefined} to={to}><Icon aria-hidden="true" size={16} />{label}</Link>;
            })}
          </nav>
          <button className="inline-flex items-center gap-2 self-start rounded-xl px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50 md:self-auto" disabled={signingOut} onClick={handleSignOut} type="button">
            <LogOut aria-hidden="true" size={16} />{signingOut ? "Saindo…" : "Sair"}
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">{location.pathname === "/app" && tenantPhoto?.path === user.pharmacyPhotoPath && <div className="mb-7 h-40 overflow-hidden rounded-3xl border border-slate-200 bg-slate-100 sm:h-52"><img alt={`Fotografia de ${user.tenantName ?? "farmácia"}`} className="size-full object-cover" src={tenantPhoto.url} /></div>}{children}</main>
    </div>
  );
}

function AppRoutes() {
  const { pathname } = useLocation();
  const user = useUser();
  const route = pathname.replace(/\/+$/, "") || "/app";
  const pages: Record<string, ReactNode> = {
    "/app": <Dashboard />,
    "/app/onboarding": <Onboarding />,
    "/app/loja": <Loja />,
    "/app/produtos": <CadastroProduto />,
    "/app/lojas/nova": <CadastroLoja />,
    "/app/pdv": <PDV />,
    "/app/vendas": ["owner", "admin", "manager", "pharmacist", "cashier"].includes(user.role ?? "")
      ? <Vendas />
      : <Navigate replace to="/app" />,
    "/app/relatorios": ["owner", "admin", "manager"].includes(user.role ?? "")
      ? <Relatorios />
      : <Navigate replace to="/app" />,
    "/app/compras": ["owner", "admin", "manager"].includes(user.role ?? "")
      ? <Compras />
      : <Navigate replace to="/app" />,
    "/app/caixa": ["owner", "admin", "manager", "cashier"].includes(user.role ?? "")
      ? <Caixa />
      : <Navigate replace to="/app" />,
    "/app/auditoria": (user.isPlatformAdmin || user.role === "owner")
      ? <Auditoria />
      : <Navigate replace to="/app" />,
    "/app/perfil": <Perfil />,
    "/app/gestao": (user.isPlatformAdmin || user.role === "owner" || user.role === "admin")
      ? <Gestao />
      : <Navigate replace to="/app" />,
  };
  return <ProtectedLayout>{pages[route] ?? <Navigate replace to="/app" />}</ProtectedLayout>;
}

export default function AuthenticatedApp() {
  return (
    <ToastProvider>
      <UserProvider><AppRoutes /></UserProvider>
    </ToastProvider>
  );
}
