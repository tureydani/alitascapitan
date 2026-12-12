"use client";

import { Loader2 } from "lucide-react";

type Variant = "primary" | "secondary" | "danger";

const variantClasses: Record<Variant, string> = {
  primary:
    "bg-[var(--color-primary)] hover:bg-[var(--color-primary-hover)] text-[var(--color-primary-foreground)]",
  secondary:
    "bg-[var(--color-bg)] hover:bg-[var(--color-border)] text-[var(--color-text)] border border-[var(--color-border)]",
  danger: "bg-[var(--color-danger)] hover:bg-[var(--color-danger-hover)] text-white",
};

export function Button({
  variant = "primary",
  loading = false,
  disabled,
  className = "",
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  loading?: boolean;
}) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 font-semibold text-sm transition disabled:opacity-60 disabled:cursor-not-allowed ${variantClasses[variant]} ${className}`}
    >
      {loading && <Loader2 size={16} className="animate-spin" />}
      {children}
    </button>
  );
}
