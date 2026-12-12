"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { apiFetch } from "@/lib/apiClient";
import { useToast } from "@/components/ui/Toast";
import { CashSession, PaymentMethod } from "@/types/admin";

export function PaymentModal({
  isOpen,
  orderId,
  pending,
  onClose,
  onPaid,
}: {
  isOpen: boolean;
  orderId: number;
  pending: number;
  onClose: () => void;
  onPaid: () => void;
}) {
  const toast = useToast();
  const [method, setMethod] = useState<PaymentMethod>("efectivo");
  const [amount, setAmount] = useState("");
  const [isMixed, setIsMixed] = useState(false);
  const [cashAmount, setCashAmount] = useState("");
  const [qrAmount, setQrAmount] = useState("");
  const [reference, setReference] = useState("");
  const [requestKey, setRequestKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [hasOpenSession, setHasOpenSession] = useState<boolean | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    // Resets the form fields each time the modal opens with the order's current balance.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAmount(String(pending));
    setIsMixed(false);
    setCashAmount(String(pending));
    setQrAmount("0");
    setReference("");
    setRequestKey(crypto.randomUUID());
    apiFetch<{ session: CashSession | null }>("/api/cash-sessions/current")
      .then((d) => setHasOpenSession(!!d.session))
      .catch(() => setHasOpenSession(false));
  }, [isOpen, pending]);

  const postPayment = (paymentMethod: PaymentMethod, paymentAmount: number) =>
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    if (isMixed) {
      const cash = Number(cashAmount) || 0;
      const qr = Number(qrAmount) || 0;
      if (cash <= 0 && qr <= 0) {
        toast.error("Ingrese al menos un monto mayor a 0");
        return;
      }
      if (cash + qr > pending) {
        toast.error("El importe supera el saldo pendiente");
        return;
      }
      setSaving(true);
      try {
        if (cash > 0) await postPayment("efectivo", cash);
        if (qr > 0) await postPayment("qr", qr);
        toast.success("Pago registrado correctamente");
        onPaid();
        onClose();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "No se pudo procesar el pago");
        onPaid();
      } finally {
        setSaving(false);
      }
      return;
    }

    const value = Number(amount);
    if (value <= 0) {
      toast.error("El importe debe ser mayor a 0");
      return;
    }
    if (value > pending) {
      toast.error("El importe supera el saldo pendiente");
      return;
    }
    setSaving(true);
    try {
      await apiFetch("/api/payments", {
        method: "POST",
        body: JSON.stringify({
          orderId,
          method,
          amount: value,
          reference: reference || null,
          requestKey,
        }),
      });
      toast.success("Pago registrado correctamente");
      onPaid();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo procesar el pago");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} title="Registrar pago" onClose={onClose}>
      <p className="text-sm text-[var(--color-text-muted)] mb-3">
        Saldo pendiente: <span className="font-semibold text-[var(--color-text)]">Bs. {pending.toFixed(2)}</span>
      </p>
      {hasOpenSession === false && (
        <p className="text-sm text-[var(--color-warning)] font-semibold mb-3">
          No hay una jornada de caja abierta. Abra una jornada en Caja antes de cobrar.
        </p>
      )}
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={isMixed}
            onChange={(e) => setIsMixed(e.target.checked)}
          />
          Pago mixto (Efectivo + QR)
        </label>
        {isMixed ? (
          <>
            <label className="flex flex-col gap-1 text-sm">
              Efectivo
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="Monto en efectivo"
                value={cashAmount}
                onChange={(e) => setCashAmount(e.target.value)}
                className="border border-[var(--color-border)] rounded-lg px-3 py-2"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              QR
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="Monto en QR"
                value={qrAmount}
                onChange={(e) => setQrAmount(e.target.value)}
                className="border border-[var(--color-border)] rounded-lg px-3 py-2"
              />
            </label>
          </>
        ) : (
          <>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as PaymentMethod)}
              className="border border-[var(--color-border)] rounded-lg px-3 py-2"
            >
              <option value="efectivo">Efectivo</option>
              <option value="tarjeta">Tarjeta</option>
              <option value="qr">QR</option>
            </select>
            <input
              type="number"
              step="0.01"
              min="0.01"
              max={pending}
              placeholder="Importe a registrar"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              className="border border-[var(--color-border)] rounded-lg px-3 py-2"
            />
          </>
        )}
        <input
          placeholder="Referencia o comprobante (opcional)"
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          className="border border-[var(--color-border)] rounded-lg px-3 py-2"
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" loading={saving} disabled={hasOpenSession === false}>
            Cobrar
          </Button>
        </div>
      </form>
    </Modal>
  );
}
