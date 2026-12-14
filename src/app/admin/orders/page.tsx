"use client";

import { useEffect, useState } from "react";
import { ChefHat, CheckCircle2, XCircle, Receipt } from "lucide-react";
import { apiFetch } from "@/lib/apiClient";
import { orderCode } from "@/lib/receiptPrint";
import { Order, OrderStatus, OrderType } from "@/types/admin";
import { Customer } from "@/types/customer";
import { Card } from "@/components/ui/Card";
import { Pagination } from "@/components/ui/Pagination";
import { SlideOver } from "@/components/admin/SlideOver";
import { OrderDetailPanel } from "@/components/admin/OrderDetailPanel";
import { useToast } from "@/components/ui/Toast";

const PAGE_SIZE = 20;

const statusLabel: Record<Order["status"], string> = {
  en_preparacion: "En preparación",
  entregado: "Entregado",
  cancelado: "Cancelado",
};

const statusStyle: Record<
  Order["status"],
  { border: string; badgeBg: string; badgeText: string; icon: typeof ChefHat }
> = {
  en_preparacion: {
    border: "border-[var(--color-warning)]",
    badgeBg: "bg-[var(--color-warning)]",
    badgeText: "text-white",
    icon: ChefHat,
  },
  entregado: {
    border: "border-[var(--color-success)]",
    badgeBg: "bg-[var(--color-success)]",
    badgeText: "text-white",
    icon: CheckCircle2,
  },
  cancelado: {
    border: "border-[var(--color-cancelled)]",
    badgeBg: "bg-[var(--color-cancelled)]",
    badgeText: "text-white",
    icon: XCircle,
  },
};

const orderTypeLabel: Record<OrderType, string> = {
  para_llevar: "Para llevar",
  en_local: "En local",
};

const orderTabs: { value: OrderStatus; label: string }[] = [
  { value: "en_preparacion", label: "Activos" },
  { value: "entregado", label: "Entregados" },
  { value: "cancelado", label: "Cancelados" },
];

export default function OrdersAdminPage() {
  const toast = useToast();
  const [orders, setOrders] = useState<Order[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [statusFilter, setStatusFilter] = useState<OrderStatus>("en_preparacion");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [openOrderId, setOpenOrderId] = useState<number | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    apiFetch<Customer[]>("/api/customers").then(setCustomers);
  }, []);

  const load = () => {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(PAGE_SIZE),
      status: statusFilter,
    });
    if (debouncedSearch) params.set("search", debouncedSearch);
    apiFetch<{ items: Order[]; total: number }>(`/api/orders?${params.toString()}`)
      .then((data) => {
        setOrders(data.items);
        setTotal(data.total);
      })
      .catch((e) => toast.error(e.message));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, statusFilter, debouncedSearch]);

  const customerName = (o: Order) => {
    if (o.customerId === null) return o.guestName?.trim() || "Cliente ocasional";
    return customers.find((c) => c.id === o.customerId)?.name ?? `#${o.customerId}`;
  };

  const orderTotal = (o: Order) =>
    o.orderItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);

  return (
    <div>
      <h1 className="text-2xl font-bold text-[var(--color-primary)] mb-4">Pedidos</h1>

      <div className="flex flex-wrap gap-2 mb-4">
        <div className="flex gap-1 bg-[var(--color-bg)] border border-[var(--color-border)] rounded-lg p-1">
          {orderTabs.map((tab) => (
            <button
              key={tab.value}
              onClick={() => {
                setStatusFilter(tab.value);
                setPage(1);
              }}
              className={`rounded-md px-3 py-1.5 text-sm font-semibold transition-colors ${
                statusFilter === tab.value
                  ? "bg-[var(--color-primary)] text-white"
                  : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <input
          placeholder="Buscar por número o cliente"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="border border-[var(--color-border)] rounded-lg px-3 py-2 flex-1 min-w-[200px]"
        />
      </div>

      {orders.length === 0 ? (
        <Card className="p-8 text-center text-[var(--color-text-muted)]">
          No hay pedidos que coincidan con el filtro.
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {orders.map((o) => {
            const style = statusStyle[o.status];
            const Icon = style.icon;
            return (
              <button
                key={o.id}
                onClick={() => setOpenOrderId(o.id)}
                className={`text-left bg-[var(--color-surface)] rounded-2xl border-2 ${style.border} shadow-sm p-4 active:scale-[0.97] transition-transform`}
              >
                <div className="flex items-center justify-between mb-3">
                  <span className="text-2xl font-bold text-[var(--color-text)]">{orderCode(o)}</span>
                  <span
                    className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold ${style.badgeBg} ${style.badgeText}`}
                  >
                    <Icon size={16} />
                    {statusLabel[o.status]}
                  </span>
                </div>

                <p className="font-semibold text-[var(--color-text)] truncate mb-1">
                  {customerName(o)}
                </p>
                <p className="text-sm text-[var(--color-text-muted)] mb-1">
                  {new Date(o.createdAt).toLocaleString()}
                </p>
                <p className="text-sm text-[var(--color-text-muted)] mb-3">
                  {orderTypeLabel[o.orderType]}
                </p>

                <div className="flex items-center justify-between pt-3 border-t border-[var(--color-border)]">
                  <span className="flex items-center gap-1.5 text-sm text-[var(--color-text-muted)]">
                    <Receipt size={16} />
                    {o.orderItems.length} {o.orderItems.length === 1 ? "item" : "items"}
                  </span>
                  <span className="text-lg font-bold text-[var(--color-text)]">
                    Bs. {orderTotal(o).toFixed(2)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} />

      <SlideOver
        isOpen={openOrderId !== null}
        title={openOrderId ? "Pedido" : ""}
        onClose={() => setOpenOrderId(null)}
      >
        {openOrderId !== null && <OrderDetailPanel orderId={openOrderId} onChanged={load} />}
      </SlideOver>
    </div>
  );
}
