"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { apiFetch } from "@/lib/apiClient";
import { useToast } from "@/components/ui/Toast";

export function CancelOrderModal({
  isOpen,
  orderId,
  onClose,
  onCancelled,
  postDelivery,
  amount,
}: {
  isOpen: boolean;
  orderId: number;
  onClose: () => void;
  onCancelled: () => void;
  postDelivery?: boolean;
  amount?: number;
}) {
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await apiFetch(`/api/orders/${orderId}`, {
        method: "PUT",
        body: JSON.stringify({ status: "cancelado", cancelReason: reason }),
      });
      toast.success(postDelivery ? "Venta anulada correctamente" : "Pedido cancelado correctamente");
      setReason("");
      onCancelled();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo cancelar el pedido");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} title={postDelivery ? "Anular venta" : "Cancelar pedido"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <p className="text-sm text-[var(--color-text-muted)]">
          {postDelivery
            ? `Esta venta ya fue entregada. Se revertirá el stock y se registrará un egreso de caja por Bs. ${(amount ?? 0).toFixed(2)}.`
            : "Si el pedido tiene pagos vigentes, anúlelos antes de cancelarlo."}
        </p>
        <input
          placeholder="Motivo de cancelación"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          required
          className="border border-[var(--color-border)] rounded-lg px-3 py-2"
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cerrar
          </Button>
          <Button type="submit" variant="danger" loading={saving}>
            Confirmar cancelación
          </Button>
        </div>
      </form>
    </Modal>
  );
}
