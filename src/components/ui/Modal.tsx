"use client";

import { X } from "lucide-react";
import { useEffect } from "react";
import { createPortal } from "react-dom";

export function Modal({
  isOpen,
  title,
  onClose,
  side = false,
  children,
}: {
  isOpen: boolean;
  title: string;
  onClose: () => void;
  /** Renders as a right-anchored slide-over instead of a centered dialog. */
  side?: boolean;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-40 flex" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40" />
      <div
        onClick={(e) => e.stopPropagation()}
        className={
          side
            ? "relative ml-auto h-full w-full max-w-md bg-[var(--color-surface)] shadow-xl overflow-y-auto"
            : "relative m-auto w-full max-w-lg bg-[var(--color-surface)] rounded-xl shadow-xl max-h-[90vh] overflow-y-auto"
        }
      >
        <div className="flex items-center justify-between border-b border-[var(--color-border)] px-4 py-3">
          <h2 className="font-semibold text-[var(--color-text)]">{title}</h2>
          <button onClick={onClose} aria-label="Cerrar" className="text-[var(--color-text-muted)]">
            <X size={20} />
          </button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>,
    document.body
  );
}
