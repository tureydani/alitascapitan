"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { apiFetch } from "@/lib/apiClient";
import { useToast } from "@/components/ui/Toast";

export function VoidPaymentModal({
  isOpen,
  paymentId,
  onClose,
  onVoided,
}: {
  isOpen: boolean;
  paymentId: number | null;
  onClose: () => void;
  onVoided: () => void;
}) {
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || paymentId === null) return;
    setSaving(true);
    try {
      await apiFetch(`/api/payments/${paymentId}`, {
        method: "PUT",
        body: JSON.stringify({ voidReason: reason }),
      });
      toast.success("Pago anulado correctamente");
      setReason("");
      onVoided();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo anular el pago");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} title="Anular pago" onClose={onClose}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <input
          placeholder="Motivo de la anulación"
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
            Anular pago
          </Button>
        </div>
      </form>
    </Modal>
  );
}
