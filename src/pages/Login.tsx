import React, { useState } from "react";
import { auth } from "../lib/firebase";
import { createUserWithEmailAndPassword, signInWithEmailAndPassword } from "firebase/auth";
import { doc, setDoc } from "firebase/firestore";
import { useNavigate } from "react-router-dom";

const Login = () => {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [modo, setModo] = useState("login"); // 'login' | 'cadastro'
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      if (modo === "login") {
        const userCredential = await signInWithEmailAndPassword(auth, email, senha);
        navigate("/");
      } else {
        const userCredential = await createUserWithEmailAndPassword(auth, email, senha);
        // Create user doc in Firestore
        if (userCredential.user) {
          await setDoc(doc(db, "users", userCredential.user.uid), {
            email: userCredential.user.email,
            displayName: email.split("@")[0],
            role: "admin",
            lojaId: null,
            criadoEm: new Date(),
          });
        }
        navigate("/");
      }
    } catch (error: any) {
      console.error(error);
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="max-w-md w-full space-y-6 bg-card p-8 rounded-xl shadow-xl">
        <div>
          <h2 className="text-2xl font-bold text-foreground text-center">
            {modo === "login" ? "Bem-vindo de volta" : "Criar conta"}
          </h2>
          <p className="text-muted-foreground text-center">
            {modo === "login" ? "Entre na sua conta" : "Registre-se para começar"}
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-sm font-medium text-foreground mb-2">
                E-mail
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="mt-1 block w-full rounded-md border-border shadow-sm focus:border-primary focus:ring-1 focus:ring-primary/64"
                placeholder="seu@email.com"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-2">
                Senha
              </label>
              <input
                type="password"
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                required
                className="mt-1 block w-full rounded-md border-border shadow-sm focus:border-primary focus:ring-1 focus:ring-primary/64"
                placeholder="Sua senha"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-md py-2.5 px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 {modo === "login" ? "bg-primary text-primary-foreground hover:bg-primary/90" : "bg-accent text-primary-foreground hover:bg-accent/90"}"
            >
              {modo === "login" ? "Entrar" : "Criar conta"}
            </button>
          </form>

          <div className="text-center text-sm text-muted-foreground mt-6">
            {modo === "login" ? (
              <p>
                Ainda não tem uma conta?{" "}
                <a
                  href="#"
                  onClick={() => setModo("cadastro")}
                  className="underline underline-offset-5 hover:text-primary"
                >
                  Cadastre-se
                </a>
              </p>
            ) : (
              <p>
                Já tem uma conta?{" "}
                <a
                  href="#"
                  onClick={() => setModo("login")}
                  className="underline underline-offset-5 hover:text-primary"
                >
                  Login
                </a>
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Login;