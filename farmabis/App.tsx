import React from "react";
import { UserProvider } from "./contexts/AuthContext";
import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import { LucideIcon } from "lucide-react";
import { Menu, X, Search, User, Settings, Home, Box, Grid, CheckCircle, Clock, Shield, Smartphone, Lock } from "lucide-react";

// Páginas
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import PDV from "./pages/PDV";
import Loja from "./pages/Loja";
import Perfil from "./pages/Perfil";
import CadastroLoja from "./pages/CadastroLoja";
import CadastroProduto from "./pages/CadastroProduto";

const navItems = [
  { path: "/", label: "Início", icon: Home },
  { path: "/loja", label: "Minha Loja", icon: Box },
  { path: "/produtos", label: "Produtos", icon: Grid },
  { path: "/pdv", label: "PDV", icon: Box },
  { path: "/perfil", label: "Perfil", icon: User },
];

function NavLink({ path, label, icon }: { path: string; label: string; icon: any }) {
  const { role, lojaId } = useUser();
  const [isActive, setIsActive] = useState(false);

  const handleClick = () => setIsActive(!isActive);

  return (
    <a
      href={path}
      onClick={(e) => e.preventDefault()}
      className={`block px-3 py-2 rounded-md text-sm font-medium text-foreground transition-colors ${isActive ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-primary"}`}
    >
      <icon className="mr-2 h-4 w-4" />
      {label}
    </a>
  );
};

export default function App() {
  return (
    <Router>
      <UserProvider>
        <div className="min-h-screen bg-background font-sans antialiased">
          {/* Header */}
          <header className="border-b border-border bg-background/80 backdrop-blur sticky top-0 z-50">
            <div className="container mx-auto flex items-center justify-between px-6 py-4">
              <div className="flex items-center gap-3">
                <LucideIcon
                  width={40}
                  height={40}
                  className="object-contain"
                  name="FARMABIS"
                />
                <span className="text-xl font-bold tracking-tight">
                  <span className="text-foreground">FARMA</span><span className="text-primary">FIS</span>
                </span>
              </div>

              <nav className="hidden md:flex items-center gap-8">
                {navItems.map((item) => (
                  <NavLink key={item.path} path={item.path} label={item.label} icon={item.icon} />
                ))}
              </nav>

              <div className="flex gap-2 items-center">
                {/** Botão de login/logout */}

                {user.uid ? (
                  <button
                    className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
                  >
                    <LucideIcon className="h-4 w-4" name={user.role === "admin" ? "user" : "log-out"} />
                    {user.role === "admin" ? "Admin" : "Sair"}
                  </button>
                ) : (
                  <button
                    className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 hover:bg-accent hover:text-accent-foreground"
                  >
                    Entrar
                  </button>
                )}
              </div>
            </div>
          </header>

          {/* Main Content */}
          <main className="flex-1 p-6">
            <Router>
              <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/login" element={<Login />} />
                <Route path="/loja" element={<Loja />} />
                <Route path="/pdv" element={<PDV />} />
                <Route path="/perfil" element={<Perfil />} />
                <Route path="/cadastro-loja" element={<CadastroLoja />} />
                <Route path="/cadastro-produto" element={<CadastroProduto />} />
              </Routes>
            </Router>
          </main>
        </div>
      </UserProvider>
    </Router>
  );
}