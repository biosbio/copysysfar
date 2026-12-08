import React from "react";
import { useUser } from "../contexts/AuthContext";
import { LucideIcon } from "lucide-react";
import { Box, Grid, BarChart3, TrendingUp, DollarSign, Users, Clipboard, Settings, Calendar, Shield, Mail, Layout } from "lucide-react";

const Dashboard = () => {
  const { role, lojaId, loading } = useUser();

  if (loading) return <div>Carregando...</div>;

  return (
    <div className="space-y-6">
      {/* Header do Dashboard */}
      <header className="border-b border-border pb-6">
        <h1 className="text-3xl font-bold text-foreground">
          Dashboard {role === "admin" ? "(Admin)" : ""}
        </h1>
        <p className="text-muted-foreground mt-1">
          Olá, {displayName || "Usuário"} | {role}
        </p>
      </header>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Box className="p-6 rounded-xl bg-card/50 hover:bg-card transition-shadow">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-muted-foreground text-xs uppercase tracking-wider">Total de Lojas</p>
              <p className="text-2xl font-bold text-foreground">5</p>
            </div>
            <Box className="p-3 rounded bg-primary/10">
              <LucideIcon className="h-5 w-5" name="ShoppingBag" />
            </div>
          </div>
        </Box>

        <Grid className="p-6 rounded-xl bg-card/50 hover:bg-card transition-shadow">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-muted-foreground text-xs uppercase tracking-wider">Produtos Cadastrados</p>
              <p className="text-2xl font-bold text-foreground">1.247</p>
            </div>
            <Grid className="p-3 rounded bg-success/10">
              <LucideIcon className="h-5 w-5" name="Package" />
            </Grid>
          </div>
        </Grid>

        <BarChart3 className="p-6 rounded-xl bg-card/50 hover:bg-card transition-shadow">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-muted-foreground text-xs uppercase tracking-wider">Vendas Hoje</p>
              <p className="text-2xl font-bold text-foreground">R$ 8.423</p>
            </div>
            <BarChart3 className="p-3 rounded bg-info/10">
              <LucideIcon className="h-5 w-5" name="TrendingUp" />
            </BarChart3>
          </div>
        </BarChart3>

        <DollarSign className="p-6 rounded-xl bg-card/50 hover:bg-card transition-shadow">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-muted-foreground text-xs uppercase tracking-wider">Lucro Mensal</p>
              <p className="text-2xl font-bold text-foreground">R$ 45.210</p>
            </div>
            <DollarSign className="p-3 rounded bg-primary/10">
              <LucideIcon className="h-5 w-5" name="DollarSign" />
            </DollarSign>
          </div>
        </DollarSign>
      </div>

      {/* Ações Rápidas */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Box className="p-4 rounded-lg bg-card/50 hover:bg-card transition-shadow cursor-pointer" onClick={() => alert("Abrir Cadastro de Loja")}>
          <Box className="h-6 w-6 rounded-md bg-primary/20 flex items-center justify-center mr-3">
            <LucideIcon className="h-4 w-4" name="Store2" />
          </Box>
          <span className="text-sm font-medium text-foreground">Nova Loja</span>
        </Box>

        <Grid className="p-4 rounded-lg bg-card/50 hover:bg-card transition-shadow cursor-pointer" onClick={() => alert("Abrir Cadastro de Produto")}>
          <Grid className="h-6 w-6 rounded-md bg-success/20 flex items-center justify-center mr-3">
            <LucideIcon className="h-4 w-4" name="Package" />
          </Grid>
          <span className="text-sm font-medium text-foreground">Novo Produto</span>
        </Grid>

        <BarChart3 className="p-4 rounded-lg bg-card/50 hover:bg-card transition-shadow cursor-pointer" onClick={() => alert("Ver Relatórios")}>
          <BarChart3 className="h-6 w-6 rounded-md bg-info/20 flex items-center justify-center mr-3">
            <LucideIcon className="h-4 w-4" name="TrendingUp" />
          </BarChart3>
          <span className="text-sm font-medium text-foreground">Relatórios</span>
        </BarChart3>

        <Shield className="p-4 rounded-lg bg-card/50 hover:bg-card transition-shadow cursor-pointer" onClick={() => alert("Configurações de Segurança")}>
          <Shield className="h-6 w-6 rounded-md bg-primary/20 flex items-center justify-center mr-3">
            <LucideIcon className="h-4 w-4" name="Shield" />
          </Shield>
          <span className="text-sm font-medium text-foreground">Segurança</span>
        </Shield>
      </div>

      {/* Últimas Vendas / Atividade */}
      <div className="bg-card p-6 rounded-xl">
        <h2 className="text-lg font-bold text-foreground mb-4">Atividade Recente</h2>
        <p className="text-muted-foreground">Nenhuma venda registrada hoje</p>
      </div>
    </div>
  );
};

export default Dashboard;