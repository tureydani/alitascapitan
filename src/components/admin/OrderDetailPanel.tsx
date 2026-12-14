"use client";

import { useEffect, useState } from "react";
import { Minus, Pencil, Plus, Printer } from "lucide-react";
import { apiFetch } from "@/lib/apiClient";
import { Order, OrderType, Settings, UserRole } from "@/types/admin";
import { Product, ProductPresentation } from "@/types/product";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { PaymentModal } from "@/components/admin/PaymentModal";
import { CancelOrderModal } from "@/components/admin/CancelOrderModal";
import { VoidPaymentModal } from "@/components/admin/VoidPaymentModal";
import { printReceipt } from "@/lib/receiptPrint";

const statusLabel: Record<Order["status"], string> = {
  en_preparacion: "En preparación",
  entregado: "Entregado",
  cancelado: "Cancelado",
};

const orderTypeLabel: Record<OrderType, string> = {
  para_llevar: "Para llevar",
  en_local: "En local",
};

const paymentMethodLabel: Record<Order["payments"][number]["method"], string> = {
  efectivo: "Efectivo",
  tarjeta: "Tarjeta",
  qr: "QR",
};

export function OrderDetailPanel({
  orderId,
  onChanged,
}: {
  orderId: number;
  onChanged?: () => void;
}) {
  const toast = useToast();
  const [order, setOrder] = useState<Order | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [presentationId, setPresentationId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [role, setRole] = useState<UserRole | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);

  const [payModalOpen, setPayModalOpen] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [voidingPaymentId, setVoidingPaymentId] = useState<number | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [guestNameInput, setGuestNameInput] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [editingDiscount, setEditingDiscount] = useState(false);
  const [discountInput, setDiscountInput] = useState("0");
  const [savingDiscount, setSavingDiscount] = useState(false);

  const load = () => {
    apiFetch<Order>(`/api/orders/${orderId}`)
      .then(setOrder)
      .catch((e) => toast.error(e.message));
    apiFetch<{ items: Product[] }>("/api/products?available=true&pageSize=100").then((d) =>
      setProducts(d.items)
    );
  };

  useEffect(() => {
    load();
    apiFetch<{ user: { role: UserRole } | null }>("/api/auth/me").then((d) =>
      setRole(d.user?.role ?? null)
    );
    apiFetch<Settings>("/api/settings").then(setSettings).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  const notifyChanged = () => {
    load();
    onChanged?.();
  };

  const computeTotals = (o: Order) => {
    const itemsSubtotal = o.orderItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
    const itemsTotal = Math.max(itemsSubtotal - o.discount, 0);
    const itemsPaid = o.payments.filter((p) => !p.voidedAt).reduce((sum, p) => sum + p.amount, 0);
    return { total: itemsTotal, pending: Math.max(itemsTotal - itemsPaid, 0) };
  };

  const handlePaymentSuccess = async () => {
    notifyChanged();
    if (!settings?.printEnabled || !settings?.autoPrintOnPayment) return;
    try {
      const updated = await apiFetch<Order>(`/api/orders/${orderId}`);
      if (computeTotals(updated).pending === 0) {
        printReceipt(updated, settings);
      }
    } catch {
      // La impresión automática es un extra; si falla, el usuario siempre puede imprimir manualmente.
    }
  };

  const presentations: (ProductPresentation & { productName: string })[] = products.flatMap((p) =>
    (p.presentations ?? []).map((pres) => ({ ...pres, productName: p.name }))
  );

  const addItem = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/order-items", {
        method: "POST",
        body: JSON.stringify({
          orderId,
          presentationId: Number(presentationId),
          quantity,
        }),
      });
      toast.success("Producto agregado al pedido");
      setPresentationId("");
      setQuantity(1);
      notifyChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo agregar el item");
    }
  };

  const removeItem = async (itemId: number) => {
    try {
      await apiFetch(`/api/order-items/${itemId}`, { method: "DELETE" });
      notifyChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo quitar el item");
    }
  };

  const startEditingName = () => {
    setGuestNameInput(order?.guestName ?? "");
    setEditingName(true);
  };

  const saveGuestName = async () => {
    const trimmed = guestNameInput.trim();
    if (!trimmed) {
      toast.error("El nombre no puede estar vacío");
      return;
    }
    setSavingName(true);
    try {
      await apiFetch(`/api/orders/${orderId}`, {
        method: "PATCH",
        body: JSON.stringify({ guestName: trimmed }),
      });
      toast.success("Nombre actualizado");
      setEditingName(false);
      notifyChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo actualizar el nombre");
    } finally {
      setSavingName(false);
    }
  };

  const updateOrderType = async (type: OrderType) => {
    if (type === order?.orderType) return;
    try {
      await apiFetch(`/api/orders/${orderId}`, {
        method: "PATCH",
        body: JSON.stringify({ orderType: type }),
      });
      notifyChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo actualizar el tipo de pedido");
    }
  };

  const startEditingDiscount = () => {
    setDiscountInput(String(order?.discount ?? 0));
    setEditingDiscount(true);
  };

  const saveDiscount = async () => {
    const value = Number(discountInput);
    if (!Number.isFinite(value) || value < 0) {
      toast.error("El descuento debe ser un número válido");
      return;
    }
    setSavingDiscount(true);
    try {
      await apiFetch(`/api/orders/${orderId}`, {
        method: "PATCH",
        body: JSON.stringify({ discount: value }),
      });
      toast.success("Descuento actualizado");
      setEditingDiscount(false);
      notifyChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo actualizar el descuento");
    } finally {
      setSavingDiscount(false);
    }
  };

  const handlePrint = () => {
    if (!order || !settings) return;
    try {
      printReceipt(order, settings);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo imprimir el comprobante");
    }
  };

  const markDelivered = async () => {
    try {
      await apiFetch(`/api/orders/${orderId}`, { method: "PUT", body: JSON.stringify({ status: "entregado" }) });
      toast.success("Pedido marcado como entregado");
      notifyChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo actualizar el pedido");
    }
  };

  if (!order) return <p className="text-[var(--color-text-muted)]">Cargando...</p>;

  const subtotal = order.orderItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const { total, pending } = computeTotals(order);
  const paid = order.payments.filter((p) => !p.voidedAt).reduce((sum, p) => sum + p.amount, 0);
  const hasActivePayments = order.payments.some((p) => !p.voidedAt);
  const editable = order.status === "en_preparacion" && !hasActivePayments;
  const nameEditable = editable && order.customerId === null;
  const canPrint = !!settings?.printEnabled && order.status !== "cancelado";
  const postDelivery = order.status === "entregado";
  const canCancel = order.status === "en_preparacion" || (postDelivery && role === "admin");
  const cancelDisabledReason = postDelivery && role !== "admin"
    ? "Solo un administrador puede anular una venta ya entregada"
    : undefined;

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1">
        <h1 className="text-2xl font-bold text-[var(--color-primary)]">Pedido #{order.dailyNumber ?? order.id}</h1>
        {canPrint && (
          <Button variant="secondary" onClick={handlePrint}>
            <Printer size={16} />
            Imprimir comprobante
          </Button>
        )}
      </div>
      {editingName ? (
        <div className="flex items-center gap-2 mb-4">
          <input
            autoFocus
            value={guestNameInput}
            onChange={(e) => setGuestNameInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") saveGuestName();
              if (e.key === "Escape") setEditingName(false);
            }}
            maxLength={120}
            className="border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] rounded-lg px-2 py-1 text-sm"
          />
          <Button onClick={saveGuestName} disabled={savingName}>
            Guardar
          </Button>
          <Button variant="secondary" onClick={() => setEditingName(false)}>
            Cancelar
          </Button>
        </div>
      ) : (
        <p className="text-[var(--color-text-muted)] mb-4 group flex items-center gap-1.5">
          <span>
            {order.customer?.name ?? order.guestName ?? "Cliente ocasional"} — {statusLabel[order.status]}
          </span>
          {nameEditable && (
            <button
              onClick={startEditingName}
              aria-label="Editar nombre del cliente"
              title="Editar nombre"
              className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity text-[var(--color-text-muted)] hover:text-[var(--color-primary)]"
            >
              <Pencil size={14} />
            </button>
          )}
        </p>
      )}

      {editable ? (
        <div className="flex gap-1 bg-[var(--color-bg)] border border-[var(--color-border)] rounded-lg p-1 mb-4 w-fit">
          {(["para_llevar", "en_local"] as OrderType[]).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => updateOrderType(type)}
              className={`rounded-md px-3 py-1.5 text-sm font-semibold transition-colors ${
                order.orderType === type
                  ? "bg-[var(--color-primary)] text-white"
                  : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
              }`}
            >
              {orderTypeLabel[type]}
            </button>
          ))}
        </div>
      ) : (
        <p className="text-sm text-[var(--color-text-muted)] mb-4">
          Tipo de pedido: <span className="font-semibold">{orderTypeLabel[order.orderType]}</span>
        </p>
      )}

      <Card className="p-4 mb-6">
        <div className="overflow-x-auto">
          <table className="w-full text-sm mb-3">
            <thead>
              <tr className="text-left">
                <th className="p-2">Presentación</th>
                <th className="p-2">Cantidad</th>
                <th className="p-2">Precio</th>
                <th className="p-2">Subtotal</th>
                <th className="p-2" />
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
                  <td className="p-2 text-right">
                    {editable && (
                      <button onClick={() => removeItem(item.id)} className="text-[var(--color-danger)] font-semibold">
                        Quitar
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-right">Subtotal: Bs. {subtotal.toFixed(2)}</p>
        <div className="flex items-center justify-end gap-2">
          {editingDiscount ? (
            <>
              <span>Descuento: Bs.</span>
              <input
                autoFocus
                type="number"
                min={0}
                step="0.01"
                value={discountInput}
                onChange={(e) => setDiscountInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") saveDiscount();
                  if (e.key === "Escape") setEditingDiscount(false);
                }}
                className="w-24 border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] rounded-lg px-2 py-1 text-right"
              />
              <Button onClick={saveDiscount} disabled={savingDiscount}>
                Guardar
              </Button>
              <Button variant="secondary" onClick={() => setEditingDiscount(false)}>
                Cancelar
              </Button>
            </>
          ) : (
            <p className="flex items-center gap-1.5 group">
              <span>Descuento: Bs. {order.discount.toFixed(2)}</span>
              {editable && (
                <button
                  onClick={startEditingDiscount}
                  aria-label="Editar descuento"
                  title="Editar descuento"
                  className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity text-[var(--color-text-muted)] hover:text-[var(--color-primary)]"
                >
                  <Pencil size={14} />
                </button>
              )}
            </p>
          )}
        </div>
        <p className="text-right font-bold text-lg">Total: Bs. {total.toFixed(2)}</p>
        <p className="text-right">Pagado: Bs. {paid.toFixed(2)}</p>
        <p className="text-right font-bold">Pendiente: Bs. {pending.toFixed(2)}</p>
      </Card>

      {editable && (
        <Card className="p-4 mb-6">
          <form onSubmit={addItem} className="flex flex-wrap gap-2 items-end">
            <select
              value={presentationId}
              onChange={(e) => setPresentationId(e.target.value)}
              required
              className="border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] rounded-lg px-3 py-2"
            >
              <option value="">Selecciona una presentación</option>
              {presentations.map((pres) => (
                <option key={pres.id} value={pres.id}>
                  {pres.productName} — {pres.name} (Bs. {pres.price})
                </option>
              ))}
            </select>
            <div className="flex items-center gap-1 border border-[var(--color-border)] rounded-lg">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Reducir cantidad"
                className="flex items-center justify-center w-11 h-11 rounded-lg text-[var(--color-text)] hover:bg-[var(--color-bg)]"
              >
                <Minus size={18} />
              </button>
              <span className="w-8 text-center font-semibold text-[var(--color-text)]">{quantity}</span>
              <button
                type="button"
                onClick={() => setQuantity((q) => q + 1)}
                aria-label="Incrementar cantidad"
                className="flex items-center justify-center w-11 h-11 rounded-lg text-[var(--color-text)] hover:bg-[var(--color-bg)]"
              >
                <Plus size={18} />
              </button>
            </div>
            <Button type="submit">Agregar item</Button>
          </form>
        </Card>
      )}

      <Card className="p-4 mb-6">
        <h2 className="font-bold text-lg mb-2">Pagos</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm mb-3">
            <thead>
              <tr className="text-left">
                <th className="p-2">Monto</th>
                <th className="p-2">Método</th>
                <th className="p-2">Fecha</th>
                <th className="p-2">Estado</th>
                <th className="p-2" />
              </tr>
            </thead>
            <tbody>
              {order.payments.map((p) => (
                <tr key={p.id} className="border-t border-[var(--color-border)]">
                  <td className="p-2">Bs. {p.amount}</td>
                  <td className="p-2">{paymentMethodLabel[p.method]}</td>
                  <td className="p-2">{new Date(p.paidAt).toLocaleString()}</td>
                  <td className="p-2">{p.voidedAt ? `Anulado (${p.voidReason})` : "Vigente"}</td>
                  <td className="p-2 text-right">
                    {role === "admin" && !p.voidedAt && order.status !== "entregado" && (
                      <button onClick={() => setVoidingPaymentId(p.id)} className="text-[var(--color-danger)] font-semibold">
                        Anular
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pending > 0 && order.status === "en_preparacion" && (
          <Button onClick={() => setPayModalOpen(true)}>Cobrar</Button>
        )}
      </Card>

      {order.status !== "cancelado" && (
        <Card className="p-4 flex flex-wrap gap-2">
          {order.status === "en_preparacion" && <Button onClick={markDelivered}>Marcar entregado</Button>}
          {canCancel && (
            <Button variant="secondary" onClick={() => setCancelModalOpen(true)}>
              {postDelivery ? "Anular venta" : "Cancelar pedido"}
            </Button>
          )}
          {!canCancel && cancelDisabledReason && (
            <Button variant="secondary" disabled title={cancelDisabledReason}>
              Anular venta
            </Button>
          )}
        </Card>
      )}

      <PaymentModal
        isOpen={payModalOpen}
        orderId={order.id}
        pending={pending}
        onClose={() => setPayModalOpen(false)}
        onPaid={handlePaymentSuccess}
      />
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
