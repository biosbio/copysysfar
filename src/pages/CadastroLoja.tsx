import React, { useState } from "react";
import { useUser, useFirestore } from "../contexts";
import { LucideIcon } from "lucide-react";

const CadastroLoja = () => {
  const { role } = useUser();
  const { addDocument } = useFirestore();
  const [nome, setNome] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [sucesso, setSucesso] = useState(false);
  const [erro, setErro] = useState("");

  if (role !== "admin") {
    return <div className="p-6 text-red-600">Apenas administradores podem cadastrar lojas.</div>;
  }

  const handleSubmit = async () => {
    try {
      await addDocument("stores", {
        nome,
        cnpj,
        status: "ativo",
        criadoEm: new Date(),
      });
      setSucesso(true);
      setNome("");
      setCnpj("");
    } catch (e: any) {
      setErro(e.message);
    }
  };

  return (
    <div className="bg-card p-6 rounded-xl shadow-sm max-w-md w-full">
      <h2 className="text-lg font-bold text-foreground mb-6">
        <LucideIcon className="mr-2 h-4 w-4" name="Store2" /> Cadastrar Loja
      </h2>

      {sucesso && (
        <div className="bg-green-100 border-green-400 text-green-800 p-4 rounded-md mb-4">
          Loja cadastrada com sucesso!
        </div>
      )}

      {erro && (
        <div className="bg-red-100 border-red-400 text-red-800 p-4 rounded-md mb-4">
          {erro}
        </div>
      )}

      <form onSubmit={(e) => {
        e.preventDefault();
        handleSubmit();
      }}>
        <div className="grid grid-cols-1 gap-4 mb-4">
          <input
            type="text"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Nome da loja (ex: Farmabis Central)"
            required
            className="w-full rounded-md border-border shadow-sm py-2 px-4 focus:outline-none focus:ring-2 focus:ring-primary/50"
            required
          />
          <input
            type="text"
            value={cnpj}
            onChange={(e) => setCnpj(e.target.value)}
            placeholder="CNPJ (00.000.000/0000-00)"
            required
            className="w-full rounded-md border-border shadow-sm py-2 px-4 focus:outline-none focus:ring-2 focus-ring-primary/50"
            required
          />
        </div>

        <div>
          <button
            type="submit"
            className="w-full rounded-md py-2.5 px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 bg-primary text-primary-foreground hover:bg-primary/90"
          >
            Cadastrar Loja
          </button>
        </div>
      </form>
    </div>
  );
};

export default CadastroLoja;