import { PaymentMethod, SaleStatus } from "@/types/admin";

export type QuickRange = "hoy" | "ayer" | "7d" | "mes";

const quickRanges: { value: QuickRange; label: string }[] = [
  { value: "hoy", label: "Hoy" },
  { value: "ayer", label: "Ayer" },
  { value: "7d", label: "Últimos 7 días" },
  { value: "mes", label: "Este mes" },
];

const methodLabel: Record<PaymentMethod, string> = {
  efectivo: "Efectivo",
  tarjeta: "Tarjeta",
  qr: "QR",
};

const statusLabel: Record<SaleStatus, string> = {
  pagado: "Pagado",
  pendiente: "Pendiente",
  parcial: "Parcial",
  anulado: "Anulado",
};

export function SalesFilters({
  search,
  from,
  to,
  method,
  saleStatus,
  onSearchChange,
  onFromChange,
  onToChange,
  onMethodChange,
  onSaleStatusChange,
  onQuickRange,
}: {
  search: string;
  from: string;
  to: string;
  method: PaymentMethod | "";
  saleStatus: SaleStatus | "";
  onSearchChange: (value: string) => void;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  onMethodChange: (value: PaymentMethod | "") => void;
  onSaleStatusChange: (value: SaleStatus | "") => void;
  onQuickRange: (range: QuickRange) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2 mb-4 items-end">
      <input
        placeholder="Buscar por número de venta o cliente"
        value={search}
        onChange={(e) => onSearchChange(e.target.value)}
        className="border border-[var(--color-border)] rounded-lg px-3 py-2 flex-1 min-w-[200px]"
      />
      <input
        type="date"
        value={from}
        onChange={(e) => onFromChange(e.target.value)}
        className="border border-[var(--color-border)] rounded-lg px-3 py-2"
      />
      <input
        type="date"
        value={to}
        onChange={(e) => onToChange(e.target.value)}
        className="border border-[var(--color-border)] rounded-lg px-3 py-2"
      />
      <div className="flex gap-1 bg-[var(--color-bg)] border border-[var(--color-border)] rounded-lg p-1">
        {quickRanges.map((r) => (
          <button
            key={r.value}
            type="button"
            onClick={() => onQuickRange(r.value)}
            className="rounded-md px-2.5 py-1.5 text-sm font-medium text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface)] transition-colors"
          >
            {r.label}
          </button>
        ))}
      </div>
      <select
        value={method}
        onChange={(e) => onMethodChange(e.target.value as PaymentMethod | "")}
        className="border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] rounded-lg px-3 py-2"
      >
        <option value="">Todos los métodos</option>
        {Object.entries(methodLabel).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <select
        value={saleStatus}
        onChange={(e) => onSaleStatusChange(e.target.value as SaleStatus | "")}
        className="border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] rounded-lg px-3 py-2"
      >
        <option value="">Todos los estados</option>
        {Object.entries(statusLabel).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </div>
  );
}
