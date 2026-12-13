"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import { Order, Settings, UserRole } from "@/types/admin";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { CancelOrderModal } from "@/components/admin/CancelOrderModal";
import { VoidPaymentModal } from "@/components/admin/VoidPaymentModal";
import { printReceipt } from "@/lib/receiptPrint";

const statusLabel: Record<Order["status"], string> = {
  en_preparacion: "En preparación",
  entregado: "Entregado",
  cancelado: "Cancelado",
};

export function SaleDetailPanel({
  orderId,
  onChanged,
}: {
  orderId: number;
  onChanged?: () => void;
}) {
  const toast = useToast();
  const [order, setOrder] = useState<Order | null>(null);
  const [role, setRole] = useState<UserRole | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [voidingPaymentId, setVoidingPaymentId] = useState<number | null>(null);

  const load = () => {
    apiFetch<Order>(`/api/orders/${orderId}`)
      .then(setOrder)
      .catch((e) => toast.error(e.message));
  };

  useEffect(() => {
    load();
    apiFetch<{ user: { role: UserRole } | null }>("/api/auth/me").then((d) =>
      setRole(d.user?.role ?? null)
    ).catch(() => {});
    apiFetch<Settings>("/api/settings").then(setSettings).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  const notifyChanged = () => {
    load();
    onChanged?.();
  };

  const handlePrint = () => {
    if (!order || !settings) return;
    try {
      printReceipt(order, settings);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo imprimir el comprobante");
    }
  };

  if (!order) return <p className="text-[var(--color-text-muted)]">Cargando...</p>;

  const gross = order.orderItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const total = gross - order.discount;
  const paid = order.payments.filter((p) => !p.voidedAt).reduce((sum, p) => sum + p.amount, 0);
  const pending = total - paid;
  const postDelivery = order.status === "entregado";
  const canCancel = order.status === "en_preparacion" || (postDelivery && role === "admin");
  const cancelDisabledReason = postDelivery && role !== "admin"
    ? "Solo un administrador puede anular una venta ya entregada"
    : undefined;

  return (
    <div>
      <h1 className="text-2xl font-bold text-[var(--color-primary)] mb-1">Venta #{order.id}</h1>
      <p className="text-[var(--color-text-muted)] mb-4">
        {order.customer?.name ?? order.guestName ?? "Cliente ocasional"} — {statusLabel[order.status]}
      </p>

      <Card className="p-4 mb-6">
        <div className="overflow-x-auto">
          <table className="w-full text-sm mb-3">
            <thead>
              <tr className="text-left">
                <th className="p-2">Presentación</th>
                <th className="p-2">Cantidad</th>
                <th className="p-2">Precio</th>
                <th className="p-2">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              {order.orderItems.map((item) => (
                <tr key={item.id} className="border-t border-[var(--color-border)]">
                  <td className="p-2">
                    {item.presentation.product.name} — {item.presentation.name}
                    {item.note && <span className="text-[var(--color-text-muted)]"> ({item.note})</span>}
                  </td>
                  <td className="p-2">{item.quantity}</td>
                  <td className="p-2">Bs. {item.unitPrice}</td>
                  <td className="p-2">Bs. {(item.unitPrice * item.quantity).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-right">Subtotal: Bs. {gross.toFixed(2)}</p>
        {order.discount > 0 && <p className="text-right">Descuento: -Bs. {order.discount.toFixed(2)}</p>}
        <p className="text-right">Total: Bs. {total.toFixed(2)}</p>
        <p className="text-right">Pagado: Bs. {paid.toFixed(2)}</p>
        <p className="text-right font-bold">Pendiente: Bs. {pending.toFixed(2)}</p>
      </Card>

      <Card className="p-4 mb-6">
        <h2 className="font-bold text-lg mb-2">Pagos</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left">
                <th className="p-2">Monto</th>
                <th className="p-2">Método</th>
                <th className="p-2">Fecha</th>
                <th className="p-2">Referencia</th>
                <th className="p-2">Estado</th>
                <th className="p-2" />
              </tr>
            </thead>
            <tbody>
              {order.payments.map((p) => (
                <tr key={p.id} className="border-t border-[var(--color-border)]">
                  <td className="p-2">Bs. {p.amount}</td>
                  <td className="p-2">{p.method}</td>
                  <td className="p-2">{new Date(p.paidAt).toLocaleString()}</td>
                  <td className="p-2">{p.reference ?? "—"}</td>
                  <td className="p-2">{p.voidedAt ? `Anulado (${p.voidReason})` : "Vigente"}</td>
                  <td className="p-2 text-right">
                    {role === "admin" && !p.voidedAt && order.status !== "entregado" && (
                      <button
                        onClick={() => setVoidingPaymentId(p.id)}
                        className="text-[var(--color-danger)] font-semibold"
                      >
                        Anular
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {order.status !== "cancelado" && (
        <Card className="p-4 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={handlePrint}>
            Reimprimir
          </Button>
          {canCancel && (
            <Button variant="danger" onClick={() => setCancelModalOpen(true)}>
              Anular venta
            </Button>
          )}
          {!canCancel && cancelDisabledReason && (
            <Button variant="danger" disabled title={cancelDisabledReason}>
              Anular venta
            </Button>
          )}
        </Card>
      )}

      <CancelOrderModal
        isOpen={cancelModalOpen}
        orderId={order.id}
        onClose={() => setCancelModalOpen(false)}
        onCancelled={notifyChanged}
        postDelivery={postDelivery}
        amount={paid}
      />
      <VoidPaymentModal
        isOpen={voidingPaymentId !== null}
        paymentId={voidingPaymentId}
        onClose={() => setVoidingPaymentId(null)}
        onVoided={notifyChanged}
      />
    </div>
  );
}
