"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { apiFetch } from "@/lib/apiClient";
import { useToast } from "@/components/ui/Toast";
import { CashSession, Order, OrderType, PaymentMethod, Settings } from "@/types/admin";
import { PosCartItem } from "@/types/pos";
import { printReceipt } from "@/lib/receiptPrint";

const orderTypeLabel: Record<OrderType, string> = {
  para_llevar: "Para llevar",
  en_local: "En local",
};

export function ConfirmOrderModal({
  isOpen,
  cart,
  customerId,
  guestName,
  orderType,
  onClose,
  onConfirmed,
  onGuestNameChange,
}: {
  isOpen: boolean;
  cart: PosCartItem[];
  customerId: number | null;
  guestName: string;
  orderType: OrderType;
  onClose: () => void;
  onConfirmed: (orderId: number) => void;
  onGuestNameChange: (name: string) => void;
}) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [hasOpenSession, setHasOpenSession] = useState<boolean | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [collectPayment, setCollectPayment] = useState(true);
  const [isMixed, setIsMixed] = useState(false);
  const [method, setMethod] = useState<PaymentMethod>("efectivo");
  const [amount, setAmount] = useState("");
  const [cashAmount, setCashAmount] = useState("");
  const [qrAmount, setQrAmount] = useState("");
  const [reference, setReference] = useState("");

  const total = cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);

  useEffect(() => {
    if (!isOpen) return;
    // Resets the payment fields each time the modal opens with the cart's current total.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCollectPayment(true);
    setIsMixed(false);
    setMethod("efectivo");
    setAmount(String(total));
    setCashAmount(String(total));
    setQrAmount("0");
    setReference("");
    apiFetch<{ session: CashSession | null }>("/api/cash-sessions/current")
      .then((d) => setHasOpenSession(!!d.session))
      .catch(() => setHasOpenSession(false));
    apiFetch<Settings>("/api/settings").then(setSettings).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const autoPrintIfFullyPaid = async (orderId: number) => {
    if (!settings?.printEnabled || !settings?.autoPrintOnPayment) return;
    try {
      const updated = await apiFetch<Order>(`/api/orders/${orderId}`);
      const subtotal = updated.orderItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
      const total = Math.max(subtotal - updated.discount, 0);
      const paid = updated.payments.filter((p) => !p.voidedAt).reduce((sum, p) => sum + p.amount, 0);
      if (Math.max(total - paid, 0) === 0) {
        printReceipt(updated, settings);
      }
    } catch {
      // La impresión automática es un extra; si falla, el usuario siempre puede imprimir manualmente.
    }
  };

  const postPayment = (orderId: number, paymentMethod: PaymentMethod, paymentAmount: number) =>
    apiFetch("/api/payments", {
      method: "POST",
      body: JSON.stringify({
        orderId,
        method: paymentMethod,
        amount: paymentAmount,
        reference: reference || null,
        requestKey: crypto.randomUUID(),
      }),
    });

  const handleConfirm = async () => {
    if (saving || cart.length === 0) return;

    if (collectPayment) {
      if (isMixed) {
        const cash = Number(cashAmount) || 0;
        const qr = Number(qrAmount) || 0;
        if (cash <= 0 && qr <= 0) {
          toast.error("Ingrese al menos un monto mayor a 0");
          return;
        }
        if (cash + qr > total) {
          toast.error("El importe supera el total del pedido");
          return;
        }
      } else {
        const value = Number(amount);
        if (value <= 0) {
          toast.error("El importe debe ser mayor a 0");
          return;
        }
        if (value > total) {
          toast.error("El importe supera el total del pedido");
          return;
        }
      }
    }

    setSaving(true);
    try {
      const order = await apiFetch<{ id: number }>("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          customerId,
          guestName: customerId ? null : guestName.trim() || null,
          orderType,
          items: cart.map((item) => ({
            presentationId: item.presentationId,
            quantity: item.quantity,
            note: item.note || null,
          })),
        }),
      });

      if (collectPayment) {
        try {
          if (isMixed) {
            const cash = Number(cashAmount) || 0;
            const qr = Number(qrAmount) || 0;
            if (cash > 0) await postPayment(order.id, "efectivo", cash);
            if (qr > 0) await postPayment(order.id, "qr", qr);
          } else {
            await postPayment(order.id, method, Number(amount));
          }
          toast.success("Pedido registrado y cobrado correctamente");
          await autoPrintIfFullyPaid(order.id);
        } catch (err) {
          toast.error(
            err instanceof Error
              ? `Pedido registrado, pero el pago no se pudo procesar: ${err.message}`
              : "Pedido registrado, pero el pago no se pudo procesar"
          );
        }
      } else {
        toast.success("Pedido registrado correctamente");
      }

      onConfirmed(order.id);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo registrar el pedido");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} title="Confirmar pedido" onClose={onClose}>
      <div className="font-pos-body">
        <p className="text-sm text-[var(--pos-text-muted)] mb-3">
          Tipo de pedido: <span className="font-semibold text-[var(--pos-text)]">{orderTypeLabel[orderType]}</span>
        </p>
        <ul className="text-sm mb-3 flex flex-col gap-2">
          {cart.map((item) => (
            <li key={item.presentationId} className="flex justify-between text-[var(--pos-text)]">
              <span>
                {item.quantity}x {item.productName} — {item.presentationName}
              </span>
              <span className="font-pos-display font-semibold">
                Bs {(item.unitPrice * item.quantity).toFixed(2)}
              </span>
            </li>
          ))}
        </ul>
        <div className="flex items-baseline justify-between bg-[var(--pos-promo-bg)] rounded-xl px-4 py-3 mb-4">
          <span className="font-medium text-[var(--pos-promo-text)]">Total</span>
          <span className="font-pos-display font-semibold text-[var(--pos-promo-amount)] text-2xl">
            Bs {total.toFixed(2)}
          </span>
        </div>

        {!customerId && (
          <input
            placeholder="Nombre para el recibo (opcional)"
            value={guestName}
            onChange={(e) => onGuestNameChange(e.target.value)}
            maxLength={120}
            className="w-full bg-[var(--pos-bg)] border-none rounded-xl px-3 py-2.5 mb-4 text-[var(--pos-text)] text-sm placeholder:text-[var(--pos-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--pos-primary)]"
          />
        )}

        <label className="flex items-center gap-2 text-sm text-[var(--pos-text)] mb-3">
          <input
            type="checkbox"
            checked={collectPayment}
            onChange={(e) => setCollectPayment(e.target.checked)}
          />
          Cobrar ahora
        </label>

        {collectPayment && (
          <div className="bg-[var(--pos-bg)] rounded-2xl p-3 mb-4 flex flex-col gap-3">
            {hasOpenSession === false && (
              <p className="text-sm text-[var(--pos-danger)] font-semibold">
                No hay una jornada de caja abierta. Abra una jornada en Caja antes de cobrar.
              </p>
            )}
            <label className="flex items-center gap-2 text-sm text-[var(--pos-text)]">
              <input type="checkbox" checked={isMixed} onChange={(e) => setIsMixed(e.target.checked)} />
              Pago mixto (Efectivo + QR)
            </label>
            {isMixed ? (
              <div className="flex gap-2">
                <label className="flex-1 flex flex-col gap-1 text-sm text-[var(--pos-text)]">
                  Efectivo
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={cashAmount}
                    onChange={(e) => setCashAmount(e.target.value)}
                    className="bg-[var(--pos-surface)] border-none rounded-xl px-3 py-2.5 text-[var(--pos-text)] focus:outline-none focus:ring-2 focus:ring-[var(--pos-primary)]"
                  />
                </label>
                <label className="flex-1 flex flex-col gap-1 text-sm text-[var(--pos-text)]">
                  QR
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={qrAmount}
                    onChange={(e) => setQrAmount(e.target.value)}
                    className="bg-[var(--pos-surface)] border-none rounded-xl px-3 py-2.5 text-[var(--pos-text)] focus:outline-none focus:ring-2 focus:ring-[var(--pos-primary)]"
                  />
                </label>
              </div>
            ) : (
              <div className="flex gap-2">
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                  className="bg-[var(--pos-surface)] border-none rounded-xl px-3 py-2.5 text-[var(--pos-text)] focus:outline-none focus:ring-2 focus:ring-[var(--pos-primary)]"
                >
                  <option value="efectivo">Efectivo</option>
                  <option value="tarjeta">Tarjeta</option>
                  <option value="qr">QR</option>
                </select>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={total}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="flex-1 bg-[var(--pos-surface)] border-none rounded-xl px-3 py-2.5 text-[var(--pos-text)] focus:outline-none focus:ring-2 focus:ring-[var(--pos-primary)]"
                />
              </div>
            )}
            <input
              placeholder="Referencia o comprobante (opcional)"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              className="w-full bg-[var(--pos-surface)] border-none rounded-xl px-3 py-2.5 text-sm text-[var(--pos-text)] placeholder:text-[var(--pos-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--pos-primary)]"
            />
          </div>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="flex-1 rounded-2xl py-3.5 font-medium text-[var(--pos-text)] border border-[var(--pos-border)] bg-transparent disabled:opacity-60"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={saving || (collectPayment && hasOpenSession === false)}
            className="flex-1 rounded-2xl py-3.5 font-pos-display font-semibold text-[var(--pos-accent-text)] bg-[var(--pos-accent-bg)] hover:bg-[var(--pos-primary-hover)] disabled:bg-[var(--pos-disabled-bg)] disabled:text-[var(--pos-disabled-text)]"
          >
            {saving ? "Confirmando..." : collectPayment ? "Confirmar y cobrar" : "Confirmar pedido"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
