"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { apiFetch } from "@/lib/apiClient";
import { useToast } from "@/components/ui/Toast";

export function OpenSessionModal({
  isOpen,
  onClose,
  onOpened,
}: {
  isOpen: boolean;
  onClose: () => void;
  onOpened: () => void;
}) {
  const toast = useToast();
  const [openingAmount, setOpeningAmount] = useState("0");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await apiFetch("/api/cash-sessions", {
        method: "POST",
        body: JSON.stringify({ openingAmount: Number(openingAmount) }),
      });
      toast.success("Jornada de caja abierta");
      setOpeningAmount("0");
      onOpened();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo abrir la jornada");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} title="Abrir jornada de caja" onClose={onClose}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <input
          type="number"
          step="0.01"
          min="0"
          placeholder="Monto de apertura"
          value={openingAmount}
          onChange={(e) => setOpeningAmount(e.target.value)}
          className="border border-[var(--color-border)] rounded-lg px-3 py-2"
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" loading={saving}>
            Abrir jornada
          </Button>
        </div>
      </form>
    </Modal>
  );
}
