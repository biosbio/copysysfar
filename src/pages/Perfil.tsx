import React from "react";
import { useUser } from "../contexts/AuthContext";
import { LucideIcon } from "lucide-react";
import { User, Mail, Shield, Calendar, Layout, Settings, LogOut } from "lucide-react";

const Perfil = () => {
  const { uid, email, displayName, role, lojaId } = useUser();

  if (!uid) return null;

  return (
    <div className="bg-card p-6 rounded-xl shadow-sm max-w-md w-full">
      <h2 className="text-lg font-bold text-foreground mb-6">
        <LucideIcon className="mr-2 h-4 w-4" name="User" /> Perfil
      </h2>

      {/* Informações do Usuário */}
      <div className="grid grid-cols-1 gap-4 mb-6">
        <div>
          <p className="text-muted-foreground text-xs uppercase tracking-wider">UID</p>
          <p className="font-medium text-foreground">{uid}</p>
        </div>
        <div>
          <p className="text-muted-foreground text-xs uppercase tracking-wider">E-mail</p>
          <p className="font-medium text-foreground">{email}</p>
        </div>
        <div>
          <p className="text-muted-foreground text-xs uppercase tracking-wider">Papel</p>
          <p className="font-medium text-foreground">{role}</p>
        </div>
        {lojaId && (
          <div>
            <p className="text-muted-foreground text-xs uppercase tracking-wider">Loja</p>
            <p className="font-medium text-foreground">Loja {lojaId}</p>
          </div>
        )}
      </div>

      {/* Configurações da Conta */}
      <div className="grid grid-cols-2 gap-4">
        <button
          onClick={() => alert("Alterar senha")]
          className="w-full rounded-md py-2.5 px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 bg-primary text-primary-foreground hover:bg-primary/90"
        >
          Alterar Senha
        </button>
        <button
          onClick={() => alert("Atualizar dados da loja")]
          className="w-full rounded-md py-2.5 px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 bg-accent text-primary-foreground hover:bg-accent/90"
        >
          Dados da Loja
        </button>
      </div>

      {/* Logout */}
      <div className="mt-6 pt-6 border-t border-border">
        <button
          onClick={() => alert("Logout simulado")]
          className="w-full rounded-md py-2.5 px-4 text-sm font-medium text-error hover:text-error transition-colors"
        >
          Sair da Conta
        </button>
      </div>
    </div>
  );
};

export default Perfil;