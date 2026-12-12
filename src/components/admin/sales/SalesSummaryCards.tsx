import { Ban, Clock, DollarSign, Receipt } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { SalesSummary } from "@/types/admin";

type Tile = {
  key: keyof SalesSummary;
  label: string;
  icon: typeof DollarSign;
  iconColor: string;
  format: (value: number) => string;
  description?: string;
};

const tiles: Tile[] = [
  {
    key: "recaudado",
    label: "Total recaudado",
    icon: DollarSign,
    iconColor: "var(--color-success)",
    format: (v) => `Bs. ${v.toFixed(2)}`,
    description: "Pagos vigentes del periodo filtrado",
  },
  {
    key: "ventas",
    label: "Ventas realizadas",
    icon: Receipt,
    iconColor: "var(--color-primary)",
    format: (v) => String(v),
    description: "Pedidos con pagos registrados (no anulados)",
  },
  {
    key: "pendiente",
    label: "Pendiente de cobro",
    icon: Clock,
    iconColor: "var(--color-warning)",
    format: (v) => `Bs. ${v.toFixed(2)}`,
    description: "Saldo que falta cobrar del periodo",
  },
  {
    key: "anuladas",
    label: "Ventas anuladas",
    icon: Ban,
    iconColor: "var(--color-danger)",
    format: (v) => String(v),
    description: "Operaciones canceladas del periodo",
  },
];

export function SalesSummaryCards({ summary }: { summary: SalesSummary | null }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
      {tiles.map((tile) => {
        const Icon = tile.icon;
        return (
          <Card key={tile.key} className="p-4">
            {summary === null ? (
              <div className="animate-pulse">
                <div className="h-4 w-24 bg-[var(--color-bg)] rounded mb-3" />
                <div className="h-7 w-16 bg-[var(--color-bg)] rounded mb-2" />
                <div className="h-3 w-32 bg-[var(--color-bg)] rounded" />
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-sm text-[var(--color-text-muted)]">{tile.label}</p>
                  <Icon size={18} style={{ color: tile.iconColor }} />
                </div>
                <p className="text-2xl font-bold text-[var(--color-text)]">
                  {tile.format(summary[tile.key])}
                </p>
                {tile.description && (
                  <p className="text-xs text-[var(--color-text-muted)] mt-1">{tile.description}</p>
                )}
              </>
            )}
          </Card>
        );
      })}
    </div>
  );
}
