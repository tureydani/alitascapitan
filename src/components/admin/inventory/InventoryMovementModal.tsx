"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { apiFetch } from "@/lib/apiClient";
import { useToast } from "@/components/ui/Toast";
import { UserRole } from "@/types/admin";

type MovementType = "entrada" | "ajuste";

export function InventoryMovementModal({
  isOpen,
  productId,
  role,
  onClose,
  onRegistered,
}: {
  isOpen: boolean;
  productId: number | null;
  role: UserRole | null;
  onClose: () => void;
  onRegistered: () => void;
}) {
  const toast = useToast();
  const [type, setType] = useState<MovementType>("entrada");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      // Resets the form each time the modal opens for a new product.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setType("entrada");
      setQuantity("");
      setReason("");
    }
  }, [isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || productId === null) return;
    setSaving(true);
    try {
      await apiFetch("/api/inventory-movements", {
        method: "POST",
        body: JSON.stringify({ productId, type, quantity: Number(quantity), reason }),
      });
      toast.success("Movimiento de inventario registrado correctamente");
      onRegistered();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo registrar el movimiento");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} title="Confirmar ajuste de inventario" onClose={onClose}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <select
          value={type}
          onChange={(e) => setType(e.target.value as MovementType)}
          className="border border-[var(--color-border)] rounded-lg px-3 py-2"
        >
          <option value="entrada">Entrada (reabastecimiento)</option>
          {role === "admin" && <option value="ajuste">Ajuste</option>}
        </select>
        <input
          type="number"
          step="0.001"
          placeholder={type === "entrada" ? "Cantidad a ingresar" : "Cantidad (negativa para restar)"}
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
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
            Registrar movimiento
          </Button>
        </div>
      </form>
    </Modal>
  );
}
