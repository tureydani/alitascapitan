"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { apiFetch } from "@/lib/apiClient";
import { useToast } from "@/components/ui/Toast";

export function CloseSessionModal({
  isOpen,
  sessionId,
  expectedCash,
  onClose,
  onClosed,
}: {
  isOpen: boolean;
  sessionId: number;
  expectedCash: number;
  onClose: () => void;
  onClosed: () => void;
}) {
  const toast = useToast();
  const [countedAmount, setCountedAmount] = useState("");
  const [saving, setSaving] = useState(false);

  const difference = countedAmount === "" ? null : Number(countedAmount) - expectedCash;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await apiFetch(`/api/cash-sessions/${sessionId}`, {
        method: "PUT",
        body: JSON.stringify({ countedAmount: Number(countedAmount) }),
      });
      toast.success("Jornada de caja cerrada");
      setCountedAmount("");
      onClosed();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo cerrar la jornada");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} title="Cerrar jornada de caja" onClose={onClose}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <p className="text-sm text-[var(--color-text-muted)]">
          Efectivo esperado: <span className="font-semibold text-[var(--color-text)]">Bs. {expectedCash.toFixed(2)}</span>
        </p>
        <input
          type="number"
          step="0.01"
          min="0"
          placeholder="Monto contado en caja"
          value={countedAmount}
          onChange={(e) => setCountedAmount(e.target.value)}
          required
          className="border border-[var(--color-border)] rounded-lg px-3 py-2"
        />
        {difference !== null && (
          <p
            className="text-sm font-semibold"
            style={{ color: difference === 0 ? "var(--color-success)" : "var(--color-warning)" }}
          >
            Diferencia: Bs. {difference.toFixed(2)}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" loading={saving}>
            Confirmar cierre
          </Button>
        </div>
      </form>
    </Modal>
  );
}
