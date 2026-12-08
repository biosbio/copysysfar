import React, { useState } from "react";
import { useUser } from "../contexts/AuthContext";
import { LucideIcon } from "lucide-react";

const PDV = () => {
  const { role, lojaId } = useUser();

  if (!lojaId) {
    return (
      <div className="min-h-screen p-6">
        <p className="text-muted-foreground">
          Selecione uma loja primeiro para acessar o PDV.
        </p>
        <button
          onClick={() => alert("Ir para gestão de lojas")}
          className="mt-4 rounded-md py-2 px-4 text-sm font-medium text-primary hover:bg-primary/10"
        >
          Gerenciar Loja
        </button>
      </div>
    );
  }

  // State do PDV
  const [carrinho, setCarrinho] = useState<Array<{nome: string; codigo: string; preco: number; quantidade: number}>>([]);
  const [inputCodigo, setInputCodigo] = useState("");
  const [total, setTotal] = useState(0);
  const [pago, setPago] = useState(0);

  // Adicionar item ao carrinho
  const adicionarItem = (codigo: string) => {
    // Buscar produto pelo código de barras (em produção seria Firestore lookup)
    const produtosMock = [
      { codigo: "7891234567890", nome: "Aspirina 500mg", preco: 15.90 },
      { codigo: "7891234567891", nome: "Paracetamol 500mg", preco: 8.50 },
      { codigo: "7891234567892", nome="Dipirona 500mg", preco: 5.90 },
    ];

    const produto = produtosMock.find((p) => p.codigo === codigo);

    if (produto) {
      const jaNoCarrinho = carrinho.find((item) => item.codigo === codigo);
      if (jaNoCarrinho) {
        setCarrinho(
          carrinho.map((item) =>
            item.codigo === codigo
              ? { ...item, quantidade: item.quantidade + 1 }
              : item
          )
        );
      } else {
        setCarrinho([...carrinho, { ...produto, quantidade: 1 }]);
      }
    }
  };

  // Calcular total
  const calcularTotal = () => {
    const t = carrinho.reduce((sum, item) => sum + item.preco * item.quantidade, 0);
    setTotal(t);
  };

  // Limpar carrinho
  const limparCarrinho = () => {
    setCarrinho([]);
    setTotal(0);
    setPago(0);
  };

  // Finalizar venda
  const finalizarVenda = () => {
    if (total === 0) return alert("Carrinho vazio");

    const troco = pago - total;
    if (pago < total) return alert("Valor pago insuficiente");
    if (pago > total) alert(`Venda finalizada! Troco: R$ ${troco.toFixed(2)}`);

    // Em produção: salvar no Firestore / gerar PIX
    limparCarrinho();
  };

  return (
    <div className="min-h-screen p-6">
      <header className="border-b border-border mb-6">
        <h1 className="text-2xl font-bold text-foreground">
          PDV - {lojaId || "Sua Loja"}
        </h1>
        <p className="text-muted-foreground">
          Código de barras ou scanear para adicionar ao carrinho
        </p>
      </header>

      {/* Scanner / Input de Código */}
      <div className="bg-card p-6 rounded-xl mb-6 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
          <div>
            <label className="block text-sm font-medium text-foreground mb-2">
              Código de Barras
            </label>
            <input
              type="text"
              value={inputCodigo}
              onChange={(e) => setInputCodigo(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && inputCodigo.trim()) {
                  adicionarItem(inputCodigo.trim());
                  setInputCodigo("");
                }
              }}
              required
              className="w-full rounded-md border-border shadow-sm py-3 px-4 text-lg focus:outline-none focus:ring-2 focus:ring-primary/50"
              placeholder="Escaneie o código ou digite..."
            />
          </div>

          <div className="flex items-end gap-3">
            <button
              onClick={() => {
                if (inputCodigo.trim()) {
                  adicionarItem(inputCodigo.trim());
                  setInputCodigo("");
                }
              }}
              className="flex-1 rounded-md py-3 px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 bg-primary text-primary-foreground hover:bg-primary/90"
            >
              Adicionar
            </button>
          </div>
        </div>
      </div>

      {/* Carrinho */}
      <div className="bg-card p-6 rounded-xl shadow-sm mb-6">
        <h2 className="text-lg font-bold text-foreground mb-4">Carrinho</h2>

        {carrinho.length === 0 && (
          <p className="text-muted-foreground">Carrinho vazio</p>
        )}

        <div className="space-y-3 max-h-96 overflow-y-auto">
          {carrinho.map((item, index) => (
            <div
              key={index}
              className="flex items-center justify-between p-3 rounded-md bg-background/50"
            >
              <div className="flex items-center gap-3">
                <LucideIcon className="h-5 w-5 text-success" name="Package" />
                <div>
                  <p className="font-medium text-foreground">{item.nome}</p>
                  <p className="text-xs text-muted-foreground">Qtd: {item.quantidade}</p>
                </div>
              </div>

              <div className="text-right">
                <p className="font-medium text-foreground">R$ {item.preco.toFixed(2)}</p>
                <p className="text-xs text-muted-foreground">R$ {(
                  item.preco * item.quantidade
                ).toFixed(2)}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Resumo do Carrinho */}
        <div className="mt-4 pt-4 border-t border-border">
          <div className="flex justify-between text-sm text-muted-foreground mb-2">
            <span>Subtotal</span>
            <span>R$ {total.toFixed(2)}</span>
          </div>
          {carrinho.length > 0 && (
            <div className="flex justify-between text-sm text-muted-foreground">
              <span>Desconto</span>
              <span>R$ 0,00</span>
            </div>
          )}
          <div className="flex justify-between text-lg font-bold text-foreground">
            <span>Total</span>
            <span>R$ {total.toFixed(2)}</span>
          </div>
        </div>
      </div>

      {/* Forma de Pagamento */}
      {total > 0 && (
        <div className="bg-card p-6 rounded-xl shadow-sm mb-6">
          <h2 className="text-lg font-bold text-foreground mb-4">Forma de Pagamento</h2>

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-foreground mb-2">
                PIX (QR Code)
              </label>
              <p className="text-xs text-muted-foreground">
                Valor: R$ {total.toFixed(2)} • Pagamento em segundos
              </p>
              <button
                className="w-full rounded-md py-2.5 px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 bg-primary text-primary-foreground hover:bg-primary/90"
              >
                Finalizar PIX
              </button>
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-2">
                Dinheiro
              </label>
              <div className="mt-2">
                <input
                  type="number"
                  value={pago}
                  onChange={(e) => setPago(Number(e.target.value))}
                  min={total}
                  step="0.01"
                  className="w-full rounded-md border-border shadow-sm py-2 px-4 focus:outline-none focus:ring-1 focus:ring-primary/64"
                  placeholder="Digite o valor recebido"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-2">
                Cartão
              </label>
              <p className="text-xs text-muted-foreground">Parcelamento em até 12x</p>
            </div>
          </div>

          <button
            onClick={finalizarVenda}
            className="w-full rounded-md py-3 px-4 text-lg font-bold transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 bg-primary text-primary-foreground hover:bg-primary/90 mt-4"
          >
            Fechar Venda
          </button>
        </div>
      )}

      {/* Ações Rápidas */}
      <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          onClick={limparCarrinho}
          className="flex-1 rounded-md py-2.5 px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 bg-error/10 text-error hover:bg-error/20"
        >
          Limpar Carrinho
        </button>
        <button
          className="flex-1 rounded-md py-2.5 px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 bg-primary text-primary-foreground hover:bg-primary/90"
        >
          Histórico
        </button>
      </div>
    </div>
  );
};

export default PDV;