"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

const variantStyles = {
  admin: {
    button:
      "px-4 py-2 rounded-lg border border-[var(--color-border)] text-[var(--color-text)] text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed",
    label: "text-sm text-[var(--color-text-muted)]",
  },
  pos: {
    button:
      "px-4 py-2.5 rounded-xl border border-[var(--pos-border)] text-[var(--pos-text)] font-pos-body font-semibold disabled:opacity-40 disabled:cursor-not-allowed",
    label: "font-pos-body text-sm text-[var(--pos-text-muted)]",
  },
};

/** Renders nothing when everything fits on one page — buttons only appear once there's more to page through. */
export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  variant = "admin",
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  variant?: "admin" | "pos";
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (totalPages <= 1) return null;

  const styles = variantStyles[variant];

  return (
    <div className="flex items-center justify-center gap-3 mt-4">
      <button
        type="button"
        onClick={() => onPageChange(page - 1)}
        disabled={page <= 1}
        aria-label="Página anterior"
        className={`flex items-center gap-1 ${styles.button}`}
      >
        <ChevronLeft size={16} />
        Anterior
      </button>
      <span className={styles.label}>
        Página {page} de {totalPages}
      </span>
      <button
        type="button"
        onClick={() => onPageChange(page + 1)}
        disabled={page >= totalPages}
        aria-label="Página siguiente"
        className={`flex items-center gap-1 ${styles.button}`}
      >
        Siguiente
        <ChevronRight size={16} />
      </button>
    </div>
  );
}
