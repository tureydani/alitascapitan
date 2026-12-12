"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import { AdminUser, UserRole } from "@/types/admin";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { ConfirmModal } from "@/components/admin/ConfirmModal";
import { useToast } from "@/components/ui/Toast";

const emptyForm = { id: null as number | null, username: "", password: "", role: "empleado" as UserRole };

export default function UsersAdminPage() {
  const toast = useToast();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [deletingUser, setDeletingUser] = useState<AdminUser | null>(null);

  const load = () =>
    apiFetch<AdminUser[]>("/api/users")
      .then(setUsers)
      .catch((e) => toast.error(e.message));

  useEffect(() => {
    load();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (form.id) {
        await apiFetch(`/api/users/${form.id}`, {
          method: "PUT",
          body: JSON.stringify({
            username: form.username,
            role: form.role,
            ...(form.password ? { password: form.password } : {}),
          }),
        });
        toast.success("Usuario actualizado correctamente");
      } else {
        await apiFetch("/api/users", {
          method: "POST",
          body: JSON.stringify({ username: form.username, password: form.password, role: form.role }),
        });
        toast.success("Usuario creado correctamente");
      }
      setForm(emptyForm);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo guardar el usuario");
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deletingUser) return;
    try {
      await apiFetch(`/api/users/${deletingUser.id}`, { method: "DELETE" });
      toast.success("Usuario eliminado correctamente");
      setDeletingUser(null);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo eliminar el usuario");
    }
  };

  return (
    <div>
      <h1 className="text-2xl font-bold text-[var(--color-primary)] mb-4">Personal</h1>

      <Card className="p-4 mb-6">
        <form onSubmit={handleSubmit} className="flex flex-wrap gap-2 items-end">
          <input
            placeholder="Usuario"
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })}
            required
            className="border border-[var(--color-border)] rounded-lg px-3 py-2"
          />
          <input
            placeholder={form.id ? "Nueva contraseña (opcional)" : "Contraseña"}
            type="password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            required={!form.id}
            className="border border-[var(--color-border)] rounded-lg px-3 py-2"
          />
          <select
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
            className="border border-[var(--color-border)] rounded-lg px-3 py-2"
          >
            <option value="admin">Admin</option>
            <option value="empleado">Empleado</option>
          </select>
          <Button type="submit" loading={saving}>
            {form.id ? "Guardar cambios" : "Crear usuario"}
          </Button>
          {form.id && (
            <Button type="button" variant="secondary" onClick={() => setForm(emptyForm)}>
              Cancelar
            </Button>
          )}
        </form>
      </Card>

      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-[var(--color-bg)]">
            <tr>
              <th className="p-2 text-left">Usuario</th>
              <th className="p-2 text-left">Rol</th>
              <th className="p-2" />
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-t border-[var(--color-border)]">
                <td className="p-2">{u.username}</td>
                <td className="p-2">{u.role}</td>
                <td className="p-2 text-right space-x-3 whitespace-nowrap">
                  <button
                    onClick={() => setForm({ id: u.id, username: u.username, password: "", role: u.role })}
                    className="text-[var(--color-primary)] font-semibold"
                  >
                    Editar
                  </button>
                  <button onClick={() => setDeletingUser(u)} className="text-[var(--color-danger)] font-semibold">
                    Eliminar
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <ConfirmModal
        isOpen={!!deletingUser}
        title="Eliminar usuario"
        message={`¿Eliminar a "${deletingUser?.username}"? Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar"
        danger
        onConfirm={confirmDelete}
        onClose={() => setDeletingUser(null)}
      />
    </div>
  );
}
