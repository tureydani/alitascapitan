"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { apiFetch } from "@/lib/apiClient";
import { Customer } from "@/types/customer";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { ConfirmModal } from "@/components/admin/ConfirmModal";
import { CustomerFormModal } from "@/components/admin/CustomerFormModal";
import { useToast } from "@/components/ui/Toast";

export default function CustomersAdminPage() {
  const toast = useToast();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [editForm, setEditForm] = useState<{ id: number; name: string; nitCi: string } | null>(null);
  const [creating, setCreating] = useState(false);
  const [deletingCustomer, setDeletingCustomer] = useState<Customer | null>(null);

  const load = () =>
    apiFetch<Customer[]>("/api/customers")
      .then(setCustomers)
      .catch((e) => toast.error(e.message));

  useEffect(() => {
    load();
  }, []);

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editForm) return;
    try {
      await apiFetch(`/api/customers/${editForm.id}`, {
        method: "PUT",
        body: JSON.stringify({ name: editForm.name, nitCi: editForm.nitCi || null }),
      });
      toast.success("Cliente actualizado correctamente");
      setEditForm(null);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo actualizar el cliente");
    }
  };

  const confirmDelete = async () => {
    if (!deletingCustomer) return;
    try {
      await apiFetch(`/api/customers/${deletingCustomer.id}`, { method: "DELETE" });
      toast.success("Cliente eliminado correctamente");
      setDeletingCustomer(null);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo eliminar el cliente");
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-bold text-[var(--color-primary)]">Clientes</h1>
        <Button onClick={() => setCreating(true)}>
          <Plus size={16} /> Nuevo cliente
        </Button>
      </div>

      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-[var(--color-bg)]">
            <tr>
              <th className="p-2 text-left">Nombre</th>
              <th className="p-2 text-left">NIT / CI</th>
              <th className="p-2" />
            </tr>
          </thead>
          <tbody>
            {customers.map((c) => (
              <tr key={c.id} className="border-t border-[var(--color-border)]">
                <td className="p-2">
                  {editForm?.id === c.id ? (
                    <form onSubmit={handleEditSubmit} className="flex flex-wrap gap-2 items-end">
                      <input
                        value={editForm.name}
                        onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                        required
                        className="border border-[var(--color-border)] rounded-lg px-2 py-1"
                      />
                      <input
                        value={editForm.nitCi}
                        onChange={(e) => setEditForm({ ...editForm, nitCi: e.target.value })}
                        placeholder="NIT / CI"
                        className="border border-[var(--color-border)] rounded-lg px-2 py-1"
                      />
                      <Button type="submit" className="px-3 py-1">
                        Guardar
                      </Button>
                      <Button type="button" variant="secondary" className="px-3 py-1" onClick={() => setEditForm(null)}>
                        Cancelar
                      </Button>
                    </form>
                  ) : (
                    c.name
                  )}
                </td>
                <td className="p-2">{editForm?.id === c.id ? "" : c.nitCi ?? "—"}</td>
                <td className="p-2 text-right space-x-3 whitespace-nowrap">
                  {editForm?.id !== c.id && (
                    <>
                      <button
                        onClick={() => setEditForm({ id: c.id, name: c.name, nitCi: c.nitCi ?? "" })}
                        className="text-[var(--color-primary)] font-semibold"
                      >
                        Editar
                      </button>
                      <button onClick={() => setDeletingCustomer(c)} className="text-[var(--color-danger)] font-semibold">
                        Eliminar
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <CustomerFormModal isOpen={creating} onClose={() => setCreating(false)} onCreated={() => load()} />
      <ConfirmModal
        isOpen={!!deletingCustomer}
        title="Eliminar cliente"
        message={`¿Eliminar a "${deletingCustomer?.name}"? Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar"
        danger
        onConfirm={confirmDelete}
        onClose={() => setDeletingCustomer(null)}
      />
    </div>
  );
}
