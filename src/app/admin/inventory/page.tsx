"use client";

import { Fragment, useEffect, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import { Product } from "@/types/product";
import { InventoryMovement, UserRole } from "@/types/admin";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { InventoryMovementModal } from "@/components/admin/inventory/InventoryMovementModal";

export default function InventoryAdminPage() {
  const toast = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [role, setRole] = useState<UserRole | null>(null);
  const [expandedProductId, setExpandedProductId] = useState<number | null>(null);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [registeringProductId, setRegisteringProductId] = useState<number | null>(null);

  const load = () =>
    apiFetch<{ items: Product[] }>("/api/products?pageSize=100")
      .then((d) => setProducts(d.items))
      .catch((e) => toast.error(e.message));

  useEffect(() => {
    load();
    apiFetch<{ user: { role: UserRole } | null }>("/api/auth/me").then((d) =>
      setRole(d.user?.role ?? null)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadMovements = (productId: number) =>
    apiFetch<InventoryMovement[]>(`/api/inventory-movements?productId=${productId}`)
      .then(setMovements)
      .catch((e) => toast.error(e.message));

  const toggleExpanded = async (productId: number) => {
    if (expandedProductId === productId) {
      setExpandedProductId(null);
      return;
    }
    setExpandedProductId(productId);
    setMovements([]);
    await loadMovements(productId);
  };

  const onRegistered = async () => {
    await load();
    if (expandedProductId !== null) await loadMovements(expandedProductId);
  };

  return (
    <div>
      <h1 className="text-2xl font-bold text-[var(--color-primary)] mb-4">Inventario</h1>

      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-[var(--color-bg)]">
            <tr>
              <th className="p-2 text-left">Producto</th>
              <th className="p-2 text-left">Unidad</th>
              <th className="p-2 text-left">Stock</th>
              <th className="p-2 text-left">Disponible</th>
              <th className="p-2" />
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <Fragment key={p.id}>
                <tr className="border-t border-[var(--color-border)]">
                  <td className="p-2">{p.name}</td>
                  <td className="p-2">{p.unit}</td>
                  <td className="p-2">{p.stock === null ? "Sin control de stock" : p.stock}</td>
                  <td className="p-2">{p.available ? "Sí" : "No"}</td>
                  <td className="p-2 text-right space-x-3 whitespace-nowrap">
                    <button onClick={() => toggleExpanded(p.id)} className="text-[var(--color-primary)] font-semibold">
                      Movimientos
                    </button>
                    {p.stock !== null && (
                      <Button className="px-3 py-1" onClick={() => setRegisteringProductId(p.id)}>
                        Registrar
                      </Button>
                    )}
                  </td>
                </tr>
                {expandedProductId === p.id && (
                  <tr className="border-t border-[var(--color-border)] bg-[var(--color-bg)]">
                    <td colSpan={5} className="p-3">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-left">
                            <th className="p-1">Tipo</th>
                            <th className="p-1">Cantidad</th>
                            <th className="p-1">Motivo</th>
                            <th className="p-1">Usuario</th>
                            <th className="p-1">Fecha</th>
                          </tr>
                        </thead>
                        <tbody>
                          {movements.map((m) => (
                            <tr key={m.id} className="border-t border-[var(--color-border)]">
                              <td className="p-1">{m.type}</td>
                              <td className="p-1">{m.quantity}</td>
                              <td className="p-1">{m.reason ?? "—"}</td>
                              <td className="p-1">#{m.userId}</td>
                              <td className="p-1">{new Date(m.createdAt).toLocaleString()}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </Card>

      <InventoryMovementModal
        isOpen={registeringProductId !== null}
        productId={registeringProductId}
        role={role}
        onClose={() => setRegisteringProductId(null)}
        onRegistered={onRegistered}
      />
    </div>
  );
}
