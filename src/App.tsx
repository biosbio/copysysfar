import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Home from "./pages/Home";

const LoginRoute = lazy(() => import("./pages/LoginRoute"));
const AuthenticatedApp = lazy(() => import("./pages/AuthenticatedApp"));

function LoadingScreen() {
  return <div className="grid min-h-screen place-items-center text-sm text-slate-500">Carregando…</div>;
}

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<LoadingScreen />}>
        <Routes>
          <Route element={<Home />} path="/" />
          <Route element={<LoginRoute />} path="/login" />
          <Route element={<AuthenticatedApp />} path="/app/*" />
          <Route element={<Navigate replace to="/app" />} path="/dashboard" />
          <Route element={<Navigate replace to="/app/loja" />} path="/loja" />
          <Route element={<Navigate replace to="/app/produtos" />} path="/produtos" />
          <Route element={<Navigate replace to="/app/pdv" />} path="/pdv" />
          <Route element={<Navigate replace to="/app/perfil" />} path="/perfil" />
          <Route element={<Navigate replace to="/" />} path="*" />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
