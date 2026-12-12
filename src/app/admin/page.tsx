import Link from "next/link";
import {
  ShoppingCart,
  ClipboardList,
  Receipt,
  Package,
  Boxes,
  Users,
  UserCog,
  Wallet,
  BarChart3,
} from "lucide-react";
import { getSession } from "@/lib/session";

type Chip = "blue" | "green" | "gold" | "clay" | "teal" | "amber" | "plum" | "slate";

const cardDefs = [
  { href: "/admin/pos", label: "Punto de venta", desc: "Cobro rápido", icon: ShoppingCart, chip: "clay" as Chip, primary: true },
  { href: "/admin/orders", label: "Pedidos", desc: "Seguimiento", icon: ClipboardList, chip: "blue" as Chip },
  { href: "/admin/sales", label: "Ventas", desc: "Historial de pagos", icon: Receipt, chip: "green" as Chip },
  { href: "/admin/products", label: "Productos", desc: "Catálogo y precios", icon: Package, chip: "gold" as Chip },
  { href: "/admin/inventory", label: "Inventario", desc: "Existencias", icon: Boxes, chip: "amber" as Chip },
  { href: "/admin/customers", label: "Clientes", desc: "Directorio", icon: Users, chip: "teal" as Chip },
  { href: "/admin/caja", label: "Caja", desc: "Movimientos", icon: Wallet, chip: "plum" as Chip },
  { href: "/admin/reports", label: "Reportes", desc: "Estadísticas", icon: BarChart3, chip: "blue" as Chip },
  { href: "/admin/users", label: "Personal", desc: "Cuentas del panel", icon: UserCog, chip: "slate" as Chip, adminOnly: true },
];

function getGreeting(hour: number) {
  if (hour < 12) return "Buenos días";
  if (hour < 19) return "Buenas tardes";
  return "Buenas noches";
}

function getTodayLabel(date: Date) {
  const text = date.toLocaleDateString("es-BO", { weekday: "long", day: "numeric", month: "long" });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export default async function AdminHomePage() {
  const session = await getSession();
  const cards = cardDefs.filter((c) => !c.adminOnly || session?.role === "admin");
  const now = new Date();

  return (
    <div>
      <h1 className="font-admin-display text-2xl sm:text-3xl font-semibold text-[var(--color-text)] mb-1">
        {getGreeting(now.getHours())}, {session?.username}
      </h1>
      <p className="font-admin-body text-[var(--color-text-muted)] mb-6">
        {getTodayLabel(now)}. Elige un módulo para continuar.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <Link
              key={c.href}
              href={c.href}
              className="module-card flex items-center gap-4 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 min-h-[112px] sm:min-h-[140px]"
            >
              <span
                className="module-card-icon flex shrink-0 items-center justify-center w-14 h-14 rounded-xl"
                style={
                  c.primary
                    ? { background: "var(--color-primary)", color: "var(--color-primary-foreground)" }
                    : { background: `var(--chip-${c.chip}-bg)`, color: `var(--chip-${c.chip}-fg)` }
                }
              >
                <Icon size={32} strokeWidth={2} />
              </span>
              <span className="font-admin-body">
                <span className="block text-lg font-semibold text-[var(--color-text)]">{c.label}</span>
                <span className="block text-sm text-[var(--color-text-muted)]">{c.desc}</span>
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
