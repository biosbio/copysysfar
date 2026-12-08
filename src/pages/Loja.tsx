import React from "react";
import { useUser } from "../contexts/AuthContext";
import { LucideIcon } from "lucide-react";
import { Store2, Package, TrendingUp, Users, Calendar, Shield, Mail, Layout, XCircle, Plus, Edit, Search } from "lucide-react";

const Loja = () => {
  const { role, lojaId, loading } = useUser();

  if (loading) return <div>Carregando...</div>;

  // State for manage store
  const [nomeLoja, setNomeLoja] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [lojas, setLojas] = useState<Array<{id: string; nome: string; cnpj: string}>>([]);

  // Load lojas - em produção isso seria do Firestore
  useEffect(() => {
    // Simulated data - em produção: onSnapshot collection stores
    setLojas([
      { id: "1", nome: "Farmabis Central", cnpj: "12.345.678/0001-90" },
      { id: "2", nome: "Farmabis Sul", cnpj: "98.765.432/0001-10" },
    ]);
  }, []);

  return (
    <div className="space-y-6">
      <header className="border-b border-border pb-6">
        <h1 className="text-3xl font-bold text-foreground">
          {role === "admin" ? "Gerenciar Lojas" : "Minha Loja"}
        </h1>
        <p className="text-muted-foreground mt-1">Gerencie sua farmácia e estoque</p>
      </header>

      {/* Formulário de Cadastro de Loja (Apenas Admin) */}
      {role === "admin" && (
        <div className="bg-card p-6 rounded-xl shadow-sm mb-6">
          <h2 className="text-lg font-semibold text-foreground mb-4">Cadastro de Nova Loja</h2>
          <form className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-foreground mb-2">
                Nome da Loja
              </label>
              <input
                type="text"
                value={nomeLoja}
                onChange={(e) => setNomeLoja(e.target.value)}
                placeholder="Ex: Farmabis Central"
                required
                className="mt-1 block w-full rounded-md border-border shadow-sm focus:border-primary focus:ring-1 focus:ring-primary/64"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-2">
                CNPJ
              </label>
              <input
                type="text"
                value={cnpj}
                onChange={(e) => setCnpj(e.target.value)}
                placeholder="12.345.678/0001-90"
                required
                className="mt-1 block w-full rounded-md border-border shadow-sm focus:border-primary focus:ring-1 focus:ring-primary/64"
                mask="00.000.000/0000-00"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-md py-2.5 px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 bg-primary text-primary-foreground hover:bg-primary/90"
            >
              Salvar Loja
            </button>
          </form>
        </div>
      )}

      {/* Lista de Lojas */}
      <div className="bg-card p-6 rounded-xl">
        <h2 className="text-lg font-semibold text-foreground mb-4">
          {role === "admin" ? "Todas as Lojas" : "Minhas Lojas"}
        </h2>

        {role === "admin" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            {lojas.map((loja) => (
              <div
                key={loja.id}
                className="p-4 rounded-lg bg-background/50 hover:bg-background/80 transition-colors"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-medium text-foreground">{loja.nome}</h3>
                    <p className="text-xs text-muted-foreground">{loja.cnpj}</p>
                  </div>
                  <div className="flex gap-2">
                    <Plus className="h-4 w-4 text-primary cursor-pointer" onClick={() => alert("Editar loja")} />
                    <XCircle className="h-4 w-4 text-error cursor-pointer" onClick={() => alert("Excluir loja")} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {!role || (role !== "admin" && lojaId)} && (
          <div>
            <p className="text-muted-foreground">Você não tem lojas cadastradas.</p>
            {role === "admin" && (
              <button
                onClick={() => alert("Adicionar primeira loja")}
                className="mt-2 inline-block rounded-md py-2 px-4 text-sm font-medium text-primary hover:bg-primary/10"
              >
                Adicionar Loja
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default Loja;