import React, { useState } from "react";
import { useUser } from "../contexts/AuthContext";
import { LucideIcon } from "lucide-react";

const CadastroProduto = () => {
  const { role, lojaId } = useUser();

  if (!lojaId) {
    return (
      <div className="min-h-screen p-6">
        <p className="text-muted-foreground">
          Selecione uma loja primeiro para cadastrar produtos.
        </p>
      </div>
    );
  }

  if (role !== "admin" && role !== "gerente") {
    return (
      <div className="p-6 text-red-600">
        Apenas administradores e gerentes podem cadastrar produtos.
      </div>
    );
  }

  const [nome, setNome] = useState("");
  const [codigoBarras, setCodigoBarras] = useState("");
  const [preco, setPreco] = useState("");
  const [estoque, setEstoque] = useState("0");
  const [sucesso, setSucesso] = useState(false);
  const [erro, setErro] = useState("");

  const handleSubmit = () => {
    if (!nome || !codigoBarras || !preco || !estoque) {
      setErro("Preencha todos os campos");
      return;
    }

    // Em produção: salvar no Firestore collection inventory/{storeId}
    setSucesso(true);
    setNome("");
    setCodigoBarras("");
    setPreco("");
    setEstoque("0");
  };

  return (
    <div className="bg-card p-6 rounded-xl shadow-sm max-w-md w-full">
      <h2 className="text-lg font-bold text-foreground mb-6">
        <LucideIcon className="mr-2 h-4 w-4" name="Package" /> Cadastrar Produto
      </h2>

      {sucesso && (
        <div className="bg-green-100 border-green-400 text-green-800 p-4 rounded-md mb-4">
          Produto cadastrado com sucesso!
        </div>
      )}

      {erro && (
        <div className="bg-red-100 border-red-400 text-red-800 p-4 rounded-md mb-4">
          {erro}
        </div>
      )}

      <form onSubmit={() => {
        handleSubmit();
      }}>
        <div className="grid grid-cols-1 gap-4 mb-4">
          <input
            type="text"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Nome do produto"
            required
            className="w-full rounded-md border-border shadow-sm py-2 px-4 focus:outline-none focus:ring-2 focus:ring-primary/50"
            required
          />
          <input
            type="text"
            value={codigoBarras}
            onChange={(e) => setCodigoBarras(e.target.value)}
            placeholder="Código de Barras"
            required
            className="w-full rounded-md border-border shadow-sm py-2 px-4 focus:outline-none focus:ring-2 focus-ring-primary/50"
            required
          />
        </div>

        <div className="grid grid-cols-2 gap-4 mb-4">
          <input
            type="number"
            value={preco}
            onChange={(e) => setPreco(e.target.value)}
            step="0.01"
            placeholder="Preço (R$)"
            required
            className="w-full rounded-md border-border shadow-sm py-2 px-4 focus:outline-none focus:ring-2 focus-ring-primary/50"
            required
          />
          <input
            type="number"
            value={estoque}
            onChange={(e) => setEstoque(e.target.value)}
            min="0"
            placeholder="Estoque atual"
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
            Cadastrar Produto
          </button>
        </div>
      </form>
    </div>
  );
};

export default CadastroProduto;