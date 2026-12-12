"use client";

import { CheckCircle2, AlertTriangle, XCircle, X } from "lucide-react";
import { createContext, useCallback, useContext, useRef, useState } from "react";

type ToastKind = "success" | "warning" | "error";

type ToastEntry = { id: number; kind: ToastKind; message: string };

type ToastApi = {
  success: (message: string) => void;
  warning: (message: string) => void;
  error: (message: string) => void;
};

const ToastContext = createContext<ToastApi | null>(null);

const AUTO_DISMISS_MS = 4000;

const styles: Record<ToastKind, { bg: string; iconColor: string; icon: typeof CheckCircle2 }> = {
  success: { bg: "var(--color-success)", iconColor: "var(--color-success-icon)", icon: CheckCircle2 },
  warning: { bg: "var(--color-warning)", iconColor: "#ffffff", icon: AlertTriangle },
  error: { bg: "var(--color-danger)", iconColor: "#ffffff", icon: XCircle },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastEntry[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (kind: ToastKind, message: string) => {
      const id = nextId.current++;
      setToasts((prev) => [...prev, { id, kind, message }]);
      if (kind !== "error") {
        setTimeout(() => dismiss(id), AUTO_DISMISS_MS);
      }
    },
    [dismiss]
  );

  const api: ToastApi = {
    success: (message) => push("success", message),
    warning: (message) => push("warning", message),
    error: (message) => push("error", message),
  };

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-80">
        {toasts.map((t) => {
          const { bg, iconColor, icon: Icon } = styles[t.kind];
          return (
            <div
              key={t.id}
              className="flex items-start gap-2 rounded-xl p-3 text-white shadow-lg"
              style={{ backgroundColor: bg }}
            >
              <Icon size={18} className="mt-0.5 shrink-0" style={{ color: iconColor }} />
              <p className="flex-1 text-sm">{t.message}</p>
              <button onClick={() => dismiss(t.id)} aria-label="Cerrar">
                <X size={16} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast debe usarse dentro de <ToastProvider>");
  return ctx;
}
