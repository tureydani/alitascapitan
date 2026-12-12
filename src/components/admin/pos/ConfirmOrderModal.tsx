"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { apiFetch } from "@/lib/apiClient";
import { useToast } from "@/components/ui/Toast";
import { OrderType } from "@/types/admin";
import { PosCartItem } from "@/types/pos";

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
}: {
  isOpen: boolean;
  cart: PosCartItem[];
  customerId: number | null;
  guestName: string;
  orderType: OrderType;
  onClose: () => void;
  onConfirmed: (orderId: number) => void;
}) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);

  const total = cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);

  const handleConfirm = async () => {
    if (saving || cart.length === 0) return;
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
      toast.success("Pedido registrado correctamente");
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
            disabled={saving}
            className="flex-1 rounded-2xl py-3.5 font-pos-display font-semibold text-[var(--pos-accent-text)] bg-[var(--pos-accent-bg)] hover:bg-[var(--pos-primary-hover)] disabled:bg-[var(--pos-disabled-bg)] disabled:text-[var(--pos-disabled-text)]"
          >
            {saving ? "Confirmando..." : "Confirmar pedido"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
