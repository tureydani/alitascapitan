"use client";

import { useEffect, useState } from "react";
import { Minus, Plus, Trash2, UserPlus } from "lucide-react";
import { apiFetch } from "@/lib/apiClient";
import { Customer } from "@/types/customer";
import { OrderType } from "@/types/admin";
import { PosCartItem } from "@/types/pos";
import { CustomerFormModal } from "@/components/admin/CustomerFormModal";

const orderTypeOptions: { value: OrderType; label: string }[] = [
  { value: "para_llevar", label: "Para llevar" },
  { value: "en_local", label: "En local" },
];

export function CurrentOrderPanel({
  cart,
  customerId,
  guestName,
  orderType,
  onQuantityChange,
  onNoteChange,
  onRemove,
  onPickCustomer,
  onGuestNameChange,
  onOrderTypeChange,
  onConfirm,
}: {
  cart: PosCartItem[];
  customerId: number | null;
  guestName: string;
  orderType: OrderType;
  onQuantityChange: (presentationId: number, quantity: number) => void;
  onNoteChange: (presentationId: number, note: string) => void;
  onRemove: (presentationId: number) => void;
  onPickCustomer: (customerId: number | null) => void;
  onGuestNameChange: (name: string) => void;
  onOrderTypeChange: (orderType: OrderType) => void;
  onConfirm: () => void;
}) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [creatingCustomer, setCreatingCustomer] = useState(false);

  useEffect(() => {
    apiFetch<Customer[]>("/api/customers").then(setCustomers);
  }, []);

  const total = cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);

  return (
    <div className="font-pos-body flex flex-col h-full bg-[var(--pos-surface)] rounded-3xl shadow-sm overflow-hidden">
      <div className="p-4 border-b border-[var(--pos-border)]">
        <h2 className="font-pos-display font-semibold text-[var(--pos-text)] text-lg mb-3">Pedido actual</h2>
        <div className="flex gap-1 bg-[var(--pos-bg)] rounded-xl p-1 mb-2">
          {orderTypeOptions.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onOrderTypeChange(opt.value)}
              className={`flex-1 rounded-lg py-2 text-sm font-semibold transition-colors ${
                orderType === opt.value
                  ? "bg-[var(--pos-accent-bg)] text-[var(--pos-accent-text)]"
                  : "text-[var(--pos-text-muted)]"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <select
            value={customerId ?? ""}
            onChange={(e) => onPickCustomer(e.target.value ? Number(e.target.value) : null)}
            className="flex-1 bg-[var(--pos-bg)] border-none rounded-xl px-3 py-2.5 text-[var(--pos-text)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--pos-primary)]"
          >
            <option value="">Cliente ocasional</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button
            onClick={() => setCreatingCustomer(true)}
            aria-label="Registrar cliente frecuente"
            title="Registrar cliente frecuente"
            className="flex items-center justify-center w-11 h-11 rounded-xl border border-[var(--pos-border)] text-[var(--pos-text)] bg-transparent"
          >
            <UserPlus size={18} />
          </button>
        </div>
        {customerId === null && (
          <input
            placeholder="Nombre para el recibo (opcional)"
            value={guestName}
            onChange={(e) => onGuestNameChange(e.target.value)}
            maxLength={120}
            className="mt-2 w-full bg-[var(--pos-bg)] border-none rounded-xl px-3 py-2.5 text-[var(--pos-text)] text-sm placeholder:text-[var(--pos-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--pos-primary)]"
          />
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
        {cart.length === 0 && (
          <p className="text-sm text-[var(--pos-text-muted)] text-center py-8">Toca un producto para agregarlo.</p>
        )}
        {cart.map((item) => (
          <div key={item.presentationId} className="bg-[var(--pos-bg)] rounded-2xl p-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-medium text-[var(--pos-text)] text-sm">
                  {item.productName} — {item.presentationName}
                </p>
                <p className="text-xs text-[var(--pos-text-muted)]">Bs {item.unitPrice} c/u</p>
              </div>
              <button
                onClick={() => onRemove(item.presentationId)}
                aria-label="Quitar"
                className="text-[var(--pos-text-muted)] hover:text-[var(--pos-danger)] transition-colors shrink-0"
              >
                <Trash2 size={18} />
              </button>
            </div>
            <div className="flex items-center gap-3 mt-3">
              <div className="flex items-center gap-1 bg-[var(--pos-surface)] rounded-full p-1">
                <button
                  onClick={() => onQuantityChange(item.presentationId, Math.max(1, item.quantity - 1))}
                  aria-label="Reducir cantidad"
                  className="flex items-center justify-center w-12 h-12 rounded-full text-[var(--pos-text)]"
                >
                  <Minus size={20} />
                </button>
                <span className="font-pos-display font-semibold text-[var(--pos-text)] w-8 text-center text-lg">
                  {item.quantity}
                </span>
                <button
                  onClick={() => onQuantityChange(item.presentationId, item.quantity + 1)}
                  aria-label="Incrementar cantidad"
                  className="flex items-center justify-center w-12 h-12 rounded-full text-[var(--pos-text)]"
                >
                  <Plus size={20} />
                </button>
              </div>
              <span className="font-pos-display font-semibold text-[var(--pos-text)] ml-auto">
                Bs {(item.unitPrice * item.quantity).toFixed(2)}
              </span>
            </div>
            <input
              placeholder="Observación (ej. sin ají)"
              value={item.note ?? ""}
              onChange={(e) => onNoteChange(item.presentationId, e.target.value)}
              className="mt-2 w-full text-sm bg-[var(--pos-surface)] rounded-xl px-3 py-2 text-[var(--pos-text)] placeholder:text-[var(--pos-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--pos-primary)]"
            />
          </div>
        ))}
      </div>

      <div className="p-4 bg-[var(--pos-promo-bg)]">
        <div className="flex items-baseline justify-between mb-3">
          <span className="font-pos-body font-medium text-[var(--pos-promo-text)]">Total</span>
          <span className="font-pos-display font-semibold text-[var(--pos-promo-amount)] text-2xl">
            Bs {total.toFixed(2)}
          </span>
        </div>
        <button
          onClick={onConfirm}
          disabled={cart.length === 0}
          className="w-full rounded-2xl py-4 font-pos-display font-semibold text-lg text-[var(--pos-accent-text)] bg-[var(--pos-accent-bg)] hover:bg-[var(--pos-primary-hover)] disabled:bg-[var(--pos-disabled-bg)] disabled:text-[var(--pos-disabled-text)] transition-colors"
        >
          Confirmar pedido
        </button>
      </div>

      <CustomerFormModal
        isOpen={creatingCustomer}
        onClose={() => setCreatingCustomer(false)}
        onCreated={(customer) => {
          setCustomers((prev) => [...prev, customer]);
          onPickCustomer(customer.id);
        }}
      />
    </div>
  );
}
