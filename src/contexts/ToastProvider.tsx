import { useCallback, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { CheckCircle2, CircleAlert, Info, X } from "lucide-react";
import { ToastContext } from "./ToastContext";
import type { ToastItem } from "./ToastContext";

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback((message: string, options: { description?: string; variant?: ToastItem["variant"] } = {}) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setItems((current) => [...current, { id, title: message, variant: options.variant ?? "info", description: options.description }].slice(-4));
    window.setTimeout(() => dismiss(id), 5000);
  }, [dismiss]);

  const value = useMemo(() => ({ toast, dismiss }), [toast, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div aria-label="Notificações" aria-live="polite" className="fixed right-4 top-4 z-[100] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-3" role="region">
        {items.map((item) => {
          const Icon = item.variant === "success" ? CheckCircle2 : item.variant === "error" ? CircleAlert : Info;
          const color = item.variant === "success" ? "text-emerald-700" : item.variant === "error" ? "text-red-700" : "text-sky-700";
          return (
            <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl shadow-slate-950/10" key={item.id} role={item.variant === "error" ? "alert" : "status"}>
              <Icon aria-hidden="true" className={`mt-0.5 shrink-0 ${color}`} size={19} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-950">{item.title}</p>
                {item.description && <p className="mt-1 text-sm leading-5 text-slate-600">{item.description}</p>}
              </div>
              <button aria-label="Fechar notificação" className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={() => dismiss(item.id)} type="button"><X aria-hidden="true" size={16} /></button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
