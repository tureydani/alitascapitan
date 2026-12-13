"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Clock, PieChart, Ban, Download } from "lucide-react";
import { apiFetch } from "@/lib/apiClient";
import { CashSession, Order, PaymentMethod, SaleRow, SaleStatus, Settings, SalesSummary, UserRole } from "@/types/admin";
import { Card } from "@/components/ui/Card";
import { Pagination } from "@/components/ui/Pagination";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { SlideOver } from "@/components/admin/SlideOver";
import { CancelOrderModal } from "@/components/admin/CancelOrderModal";
import { SaleDetailPanel } from "@/components/admin/sales/SaleDetailPanel";
import { SalesSummaryCards } from "@/components/admin/sales/SalesSummaryCards";
import { SalesFilters, QuickRange } from "@/components/admin/sales/SalesFilters";
import { exportSalesCsv } from "@/lib/exportCsv";
import { printReceipt } from "@/lib/receiptPrint";

const PAGE_SIZE = 20;
const EXPORT_PAGE_SIZE = 100;

const methodLabel: Record<PaymentMethod, string> = {
  efectivo: "Efectivo",
  tarjeta: "Tarjeta",
  qr: "QR",
};

const statusStyle: Record<
  SaleStatus,
  { badgeBg: string; badgeText: string; icon: typeof CheckCircle2; label: string }
> = {
  pagado: {
    badgeBg: "bg-[var(--color-success)]",
    badgeText: "text-white",
    icon: CheckCircle2,
    label: "Pagado",
  },
  pendiente: {
    badgeBg: "bg-[var(--color-warning)]",
    badgeText: "text-white",
    icon: Clock,
    label: "Pendiente",
  },
  parcial: {
    badgeBg: "bg-[var(--color-primary)]",
    badgeText: "text-white",
    icon: PieChart,
    label: "Parcial",
  },
  anulado: {
    badgeBg: "bg-[var(--color-danger)]",
    badgeText: "text-white",
    icon: Ban,
    label: "Anulado",
  },
};

/** Formatea una fecha local como YYYY-MM-DD, evitando el corrimiento de día de toISOString (UTC). */
function toDateInput(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Instante exacto (ISO, con offset real) de la medianoche LOCAL de `dateStr`
 * (YYYY-MM-DD). `new Date("YYYY-MM-DD")` se interpretaría como medianoche
 * UTC, no local — por eso se construyen los componentes y se usa
 * `toISOString()` solo al final, cuando ya representa el instante correcto.
 */
export function localDayStartIso(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0).toISOString();
}

/** Igual que `localDayStartIso`, pero para el día siguiente (límite superior exclusivo). */
export function localNextDayStartIso(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d + 1, 0, 0, 0, 0).toISOString();
}

export default function SalesAdminPage() {
  const toast = useToast();
  const [items, setItems] = useState<SaleRow[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<SalesSummary | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [method, setMethod] = useState<PaymentMethod | "">("");
  const [saleStatus, setSaleStatus] = useState<SaleStatus | "">("");
  const [openOrderId, setOpenOrderId] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);
  const [scope, setScope] = useState<"caja" | "todos">("caja");
  const [currentSession, setCurrentSession] = useState<CashSession | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [role, setRole] = useState<UserRole | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [cancelTarget, setCancelTarget] = useState<{
    orderId: number;
    postDelivery: boolean;
    amount: number;
  } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    apiFetch<{ user: { role: UserRole } | null }>("/api/auth/me").then((d) =>
      setRole(d.user?.role ?? null)
    ).catch(() => {});
    apiFetch<Settings>("/api/settings").then(setSettings).catch(() => {});
    apiFetch<{ session: CashSession | null }>("/api/cash-sessions/current")
      .then((d) => setCurrentSession(d.session))
      .catch(() => setCurrentSession(null))
      .finally(() => setSessionChecked(true));
  }, []);

  // Se envían instantes exactos (no fechas "ingenuas") para que "Hoy" y
  // cualquier rango manual cubran el día completo en la hora LOCAL del
  // usuario, sin importar la zona horaria del servidor. `buildSalesWhere`
  // trata `to` como límite superior exclusivo.
  const buildParams = (pageOverride?: number, pageSizeOverride?: number) => {
    const params = new URLSearchParams({
      page: String(pageOverride ?? page),
      pageSize: String(pageSizeOverride ?? PAGE_SIZE),
    });
    if (debouncedSearch) params.set("search", debouncedSearch);
    if (from) params.set("from", localDayStartIso(from));
    if (to) params.set("to", localNextDayStartIso(to));
    if (method) params.set("method", method);
    if (saleStatus) params.set("saleStatus", saleStatus);
    if (scope === "caja" && currentSession) params.set("cashSessionId", String(currentSession.id));
    return params;
  };

  // En alcance "caja actual" sin jornada abierta no hay nada que mostrar:
  // se evita pedirlo al servidor (no hay cashSessionId que filtrar) y se
  // deja la lista y el resumen en blanco hasta que se abra una jornada.
  const scopeHasNoData = scope === "caja" && sessionChecked && !currentSession;

  const load = (signal?: AbortSignal) => {
    if (scopeHasNoData) {
      Promise.resolve().then(() => {
        setItems([]);
        setTotal(0);
      });
      return;
    }
    const params = buildParams();
    apiFetch<{ items: SaleRow[]; total: number }>(`/api/sales?${params.toString()}`, { signal })
      .then((data) => {
        setItems(data.items);
        setTotal(data.total);
      })
      .catch((e) => {
        if (e instanceof Error && e.name === "AbortError") return;
        toast.error(e.message);
      });
  };

  const loadSummary = (signal?: AbortSignal) => {
    if (scopeHasNoData) {
      Promise.resolve().then(() => setSummary({ recaudado: 0, ventas: 0, pendiente: 0, anuladas: 0 }));
      return;
    }
    const params = buildParams(1);
    apiFetch<SalesSummary>(`/api/reports/sales-summary?${params.toString()}`, { signal })
      .then(setSummary)
      .catch((e) => {
        if (e instanceof Error && e.name === "AbortError") return;
        toast.error(e.message);
      });
  };

  // Un cambio de filtro rápido (p.ej. escribir en el buscador) dispara un
  // nuevo efecto antes de que el anterior responda; se cancela la petición
  // en vuelo para que una respuesta vieja no sobrescriba el resultado del
  // filtro actual.
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, debouncedSearch, from, to, method, saleStatus, scope, currentSession, sessionChecked]);

  useEffect(() => {
    const controller = new AbortController();
    loadSummary(controller.signal);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, from, to, method, saleStatus, scope, currentSession, sessionChecked]);

  const applyQuickRange = (range: QuickRange) => {
    const today = new Date();
    if (range === "hoy") {
      const d = toDateInput(today);
      setFrom(d);
      setTo(d);
    } else if (range === "ayer") {
      const y = new Date(today);
      y.setDate(y.getDate() - 1);
      const d = toDateInput(y);
      setFrom(d);
      setTo(d);
    } else if (range === "7d") {
      const start = new Date(today);
      start.setDate(start.getDate() - 6);
      setFrom(toDateInput(start));
      setTo(toDateInput(today));
    } else if (range === "mes") {
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      setFrom(toDateInput(start));
      setTo(toDateInput(today));
    }
    setPage(1);
  };

  const handlePrintRow = async (orderId: number) => {
    if (!settings) return;
    try {
      const order = await apiFetch<Order>(`/api/orders/${orderId}`);
      printReceipt(order, settings);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo imprimir el comprobante");
    }
  };

  const handleCancelRow = async (orderId: number) => {
    try {
      const order = await apiFetch<Order>(`/api/orders/${orderId}`);
      const postDelivery = order.status === "entregado";
      if (postDelivery && role !== "admin") {
        toast.error("Solo un administrador puede anular una venta ya entregada");
        return;
      }
      const amount = order.payments.filter((p) => !p.voidedAt).reduce((sum, p) => sum + p.amount, 0);
      setCancelTarget({ orderId, postDelivery, amount });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo cargar la venta");
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const all: SaleRow[] = [];
      let exportPage = 1;
      // El filtro actual puede tener más filas que la página visible: se
      // recorren todas las páginas a pageSize=100 antes de exportar.
      for (;;) {
        const params = buildParams(exportPage, EXPORT_PAGE_SIZE);
        const data = await apiFetch<{ items: SaleRow[]; total: number }>(`/api/sales?${params.toString()}`);
        all.push(...data.items);
        if (all.length >= data.total || data.items.length === 0) break;
        exportPage += 1;
      }
      exportSalesCsv(all);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo exportar el CSV");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      <h1 className="text-2xl font-bold text-[var(--color-primary)] mb-4">Ventas</h1>

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="flex gap-1 bg-[var(--color-bg)] border border-[var(--color-border)] rounded-lg p-1">
          <button
            type="button"
            onClick={() => setScope("caja")}
            className={`rounded-md px-3 py-1.5 text-sm font-semibold transition-colors ${
              scope === "caja"
                ? "bg-[var(--color-primary)] text-[var(--color-primary-foreground)]"
                : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
            }`}
          >
            Caja actual
          </button>
          <button
            type="button"
            onClick={() => setScope("todos")}
            className={`rounded-md px-3 py-1.5 text-sm font-semibold transition-colors ${
              scope === "todos"
                ? "bg-[var(--color-primary)] text-[var(--color-primary-foreground)]"
                : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
            }`}
          >
            Todos los tiempos
          </button>
        </div>
        {scope === "caja" &&
          sessionChecked &&
          (currentSession ? (
            <span className="text-sm text-[var(--color-text-muted)]">
              Jornada #{currentSession.id} — abierta {new Date(currentSession.openedAt).toLocaleString()}
            </span>
          ) : (
            <span className="text-sm text-[var(--color-warning)] font-semibold">
              No hay una jornada de caja abierta: abra una en Caja para ver lo recaudado hoy.
            </span>
          ))}
      </div>

      <SalesSummaryCards summary={summary} />

      <div className="flex flex-wrap items-end justify-between gap-2 mb-2">
        <SalesFilters
          search={search}
          from={from}
          to={to}
          method={method}
          saleStatus={saleStatus}
          onSearchChange={setSearch}
          onFromChange={(v) => {
            setFrom(v);
            setPage(1);
          }}
          onToChange={(v) => {
            setTo(v);
            setPage(1);
          }}
          onMethodChange={(v) => {
            setMethod(v);
            setPage(1);
          }}
          onSaleStatusChange={(v) => {
            setSaleStatus(v);
            setPage(1);
          }}
          onQuickRange={applyQuickRange}
        />
        <Button variant="secondary" onClick={handleExport} loading={exporting}>
          {!exporting && <Download size={16} />}
          Exportar CSV
        </Button>
      </div>

      {items.length === 0 ? (
        <Card className="p-8 text-center text-[var(--color-text-muted)]">
          No hay ventas que coincidan con el filtro.
        </Card>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[var(--color-bg)]">
              <tr>
                <th className="p-2 text-left">Venta</th>
                <th className="p-2 text-left">Fecha</th>
                <th className="p-2 text-left">Cliente</th>
                <th className="p-2 text-left">Método</th>
                <th className="p-2 text-left">Monto</th>
                <th className="p-2 text-left">Estado</th>
                <th className="p-2 text-left" />
              </tr>
            </thead>
            <tbody>
              {items.map((row) => {
                const style = statusStyle[row.status];
                const Icon = style.icon;
                return (
                  <tr key={row.orderId} className="border-t border-[var(--color-border)]">
                    <td className="p-2">#{row.orderId}</td>
                    <td className="p-2">{new Date(row.refDate).toLocaleString()}</td>
                    <td className="p-2">{row.customerName}</td>
                    <td className="p-2">{row.methods.map((m) => methodLabel[m]).join(" + ") || "—"}</td>
                    <td className="p-2">Bs. {row.total.toFixed(2)}</td>
                    <td className="p-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${style.badgeBg} ${style.badgeText}`}
                      >
                        <Icon size={14} />
                        {style.label}
                      </span>
                    </td>
                    <td className="p-2 text-right whitespace-nowrap space-x-3">
                      <button
                        onClick={() => setOpenOrderId(row.orderId)}
                        className="text-[var(--color-primary)] font-semibold"
                      >
                        Ver detalle
                      </button>
                      {row.status !== "anulado" && (
                        <>
                          <button
                            onClick={() => handlePrintRow(row.orderId)}
                            className="text-[var(--color-text-muted)] font-semibold"
                          >
                            Reimprimir
                          </button>
                          <button
                            onClick={() => handleCancelRow(row.orderId)}
                            className="text-[var(--color-danger)] font-semibold"
                          >
                            Anular
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} />

      <SlideOver
        isOpen={openOrderId !== null}
        title={openOrderId ? `Venta #${openOrderId}` : ""}
        onClose={() => setOpenOrderId(null)}
      >
        {openOrderId !== null && (
          <SaleDetailPanel
            orderId={openOrderId}
            onChanged={() => {
              load();
              loadSummary();
            }}
          />
        )}
      </SlideOver>

      <CancelOrderModal
        isOpen={cancelTarget !== null}
        orderId={cancelTarget?.orderId ?? 0}
        onClose={() => setCancelTarget(null)}
        onCancelled={() => {
          load();
          loadSummary();
        }}
        postDelivery={cancelTarget?.postDelivery}
        amount={cancelTarget?.amount}
      />
    </div>
  );
}
