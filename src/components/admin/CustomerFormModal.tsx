"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { apiFetch } from "@/lib/apiClient";
import { useToast } from "@/components/ui/Toast";
import { Customer } from "@/types/customer";

export function CustomerFormModal({
  isOpen,
  onClose,
  onCreated,
}: {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (customer: Customer) => void;
}) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [nitCi, setNitCi] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const customer = await apiFetch<Customer>("/api/customers", {
        method: "POST",
        body: JSON.stringify({ name, nitCi: nitCi || null }),
      });
      toast.success("Cliente registrado correctamente");
      setName("");
      setNitCi("");
      onCreated(customer);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo registrar el cliente");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} title="Nuevo cliente" onClose={onClose}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <input
          placeholder="Nombre"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          className="border border-[var(--color-border)] rounded-lg px-3 py-2"
        />
        <input
          placeholder="NIT / CI (opcional)"
          value={nitCi}
          onChange={(e) => setNitCi(e.target.value)}
          className="border border-[var(--color-border)] rounded-lg px-3 py-2"
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" loading={saving}>
            Registrar cliente
          </Button>
        </div>
      </form>
    </Modal>
  );
}
