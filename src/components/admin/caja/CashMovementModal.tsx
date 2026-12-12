"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { apiFetch } from "@/lib/apiClient";
import { useToast } from "@/components/ui/Toast";
import { CashMoveType } from "@/types/admin";

export function CashMovementModal({
  isOpen,
  onClose,
  onRegistered,
}: {
  isOpen: boolean;
  onClose: () => void;
  onRegistered: () => void;
}) {
  const toast = useToast();
  const [type, setType] = useState<CashMoveType>("egreso");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await apiFetch("/api/cash-movements", {
        method: "POST",
        body: JSON.stringify({ type, amount: Number(amount), reason }),
      });
      toast.success(type === "ingreso" ? "Ingreso registrado correctamente" : "Egreso registrado correctamente");
      setAmount("");
      setReason("");
      onRegistered();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo registrar el movimiento");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} title="Registrar ingreso o egreso" onClose={onClose}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <select
          value={type}
          onChange={(e) => setType(e.target.value as CashMoveType)}
          className="border border-[var(--color-border)] rounded-lg px-3 py-2"
        >
          <option value="egreso">Egreso</option>
          <option value="ingreso">Ingreso</option>
        </select>
        <input
          type="number"
          step="0.01"
          min="0.01"
          placeholder="Monto"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          required
          className="border border-[var(--color-border)] rounded-lg px-3 py-2"
        />
        <input
          placeholder="Motivo"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          required
          className="border border-[var(--color-border)] rounded-lg px-3 py-2"
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" loading={saving}>
            Registrar
          </Button>
        </div>
      </form>
    </Modal>
  );
}
