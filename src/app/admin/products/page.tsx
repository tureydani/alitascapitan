"use client";

import React, { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import { Product, ProductPresentation, ProductUnit } from "@/types/product";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ConfirmModal } from "@/components/admin/ConfirmModal";
import { useToast } from "@/components/ui/Toast";
import { Plus } from "lucide-react";

const emptyForm = {
  id: null as number | null,
  name: "",
  unit: "unidad" as ProductUnit,
  stock: "",
  available: true,
};

const emptyPresentationForm = { id: null as number | null, name: "", price: "", units: "1" };

/**
 * Renders a preview of a File picked in the image input. The object URL is
 * set on the <img> imperatively (never through React state), so creating
 * and revoking it stays out of render entirely — only the effect touches it.
 */
function ImageFilePreview({ file }: { file: File }) {
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (imgRef.current) imgRef.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return <img ref={imgRef} alt="Vista previa" className="h-16 w-16 object-cover rounded-lg" />;
}

export default function ProductsAdminPage() {
  const toast = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [expandedProductId, setExpandedProductId] = useState<number | null>(null);
  const [presentations, setPresentations] = useState<ProductPresentation[]>([]);
  const [presentationForm, setPresentationForm] = useState(emptyPresentationForm);
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);
  const [deletingPresentationId, setDeletingPresentationId] = useState<number | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [existingImageUrl, setExistingImageUrl] = useState<string | null>(null);
  const [imageInputKey, setImageInputKey] = useState(0);
  const [isFormOpen, setIsFormOpen] = useState(false);

  const load = () =>
    apiFetch<{ items: Product[] }>("/api/products?pageSize=100")
      .then((data) => setProducts(data.items))
      .catch((e) => toast.error(e.message));

  useEffect(() => {
    load();
  }, []);

  const startEdit = (p: Product) => {
    setForm({
      id: p.id,
      name: p.name,
      unit: p.unit,
      stock: p.stock === null ? "" : String(p.stock),
      available: p.available,
    });
    setExistingImageUrl(p.imageUrl);
    setImageFile(null);
    setImageInputKey((k) => k + 1);
    setIsFormOpen(true);
  };

  const resetForm = () => {
    setForm(emptyForm);
    setImageFile(null);
    setExistingImageUrl(null);
    setImageInputKey((k) => k + 1);
    setIsFormOpen(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      let productId: number;
      if (form.id) {
        // Stock is not editable here — it only changes through /admin/inventory's
        // movements (or /api/inventory-movements), which keep an audit trail.
        await apiFetch(`/api/products/${form.id}`, {
          method: "PUT",
          body: JSON.stringify({ name: form.name, unit: form.unit, available: form.available }),
        });
        productId = form.id;
        toast.success("Producto actualizado correctamente");
      } else {
        const created = await apiFetch<Product>("/api/products", {
          method: "POST",
          body: JSON.stringify({
            name: form.name,
            unit: form.unit,
            stock: form.stock === "" ? null : Number(form.stock),
            available: form.available,
          }),
        });
        productId = created.id;
        toast.success("Producto creado correctamente");
      }
      if (imageFile) {
        try {
          const fd = new FormData();
          fd.append("file", imageFile);
          await apiFetch(`/api/products/${productId}/image`, { method: "POST", body: fd });
        } catch (imgErr) {
          toast.error(imgErr instanceof Error ? imgErr.message : "No se pudo subir la imagen");
        }
      }
      resetForm();
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo guardar el producto");
    } finally {
      setSaving(false);
    }
  };

  const confirmDeleteProduct = async () => {
    if (!deletingProduct) return;
    try {
      await apiFetch(`/api/products/${deletingProduct.id}`, { method: "DELETE" });
      if (expandedProductId === deletingProduct.id) setExpandedProductId(null);
      toast.success("Producto eliminado correctamente");
      setDeletingProduct(null);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo eliminar el producto");
    }
  };

  const toggleExpanded = async (p: Product) => {
    if (expandedProductId === p.id) {
      setExpandedProductId(null);
      return;
    }
    setExpandedProductId(p.id);
    setPresentationForm(emptyPresentationForm);
    setPresentations([]);
    await loadPresentations(p.id);
  };

  const loadPresentations = (productId: number) =>
    apiFetch<ProductPresentation[]>(`/api/product-presentations?productId=${productId}`)
      .then(setPresentations)
      .catch((e) => toast.error(e.message));

  const handlePresentationSubmit = async (e: React.FormEvent, productId: number) => {
    e.preventDefault();
    try {
      const body = JSON.stringify({
        productId,
        name: presentationForm.name,
        price: Number(presentationForm.price),
        units: Number(presentationForm.units),
      });
      if (presentationForm.id) {
        await apiFetch(`/api/product-presentations/${presentationForm.id}`, {
          method: "PUT",
          body: JSON.stringify({
            name: presentationForm.name,
            price: Number(presentationForm.price),
            units: Number(presentationForm.units),
          }),
        });
      } else {
        await apiFetch("/api/product-presentations", { method: "POST", body });
      }
      toast.success("Presentación guardada correctamente");
      setPresentationForm(emptyPresentationForm);
      await loadPresentations(productId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo guardar la presentación");
    }
  };

  const confirmDeletePresentation = async () => {
    if (deletingPresentationId === null || expandedProductId === null) return;
    try {
      await apiFetch(`/api/product-presentations/${deletingPresentationId}`, { method: "DELETE" });
      toast.success("Presentación eliminada correctamente");
      setDeletingPresentationId(null);
      await loadPresentations(expandedProductId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo eliminar la presentación");
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-bold text-[var(--color-primary)]">Productos</h1>
        <Button onClick={() => setIsFormOpen(true)}>
          <Plus size={16} className="mr-1" />
          Nuevo producto
        </Button>
      </div>

      <Modal
        isOpen={isFormOpen}
        title={form.id ? "Editar producto" : "Nuevo producto"}
        onClose={resetForm}
      >
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <input
            placeholder="Nombre"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            required
            className="border border-[var(--color-border)] rounded-lg px-3 py-2"
          />
          <select
            value={form.unit}
            onChange={(e) => setForm({ ...form, unit: e.target.value as ProductUnit })}
            className="border border-[var(--color-border)] rounded-lg px-3 py-2"
          >
            <option value="unidad">Unidad</option>
            <option value="kg">Kg</option>
            <option value="litro">Litro</option>
          </select>
          <input
            placeholder="Stock (vacío = sin control)"
            type="number"
            min="0"
            value={form.stock}
            onChange={(e) => setForm({ ...form, stock: e.target.value })}
            disabled={!!form.id}
            className="border border-[var(--color-border)] rounded-lg px-3 py-2 disabled:opacity-60"
          />
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.available}
              onChange={(e) => setForm({ ...form, available: e.target.checked })}
            />
            Disponible
          </label>
          <div className="flex flex-col gap-2">
            <span className="text-sm text-[var(--color-text-muted)]">Imagen del producto</span>
            <div className="flex items-center gap-3">
              {imageFile ? (
                <ImageFilePreview file={imageFile} />
              ) : existingImageUrl ? (
                <img src={existingImageUrl} alt="Vista previa" className="h-16 w-16 object-cover rounded-lg" />
              ) : (
                <div className="h-16 w-16 rounded-lg bg-[var(--color-bg)] border border-dashed border-[var(--color-border)]" />
              )}
              <input
                key={imageInputKey}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => setImageFile(e.target.files?.[0] ?? null)}
                className="text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={resetForm} disabled={saving}>
              Cancelar
            </Button>
            <Button type="submit" loading={saving}>
              {form.id ? "Guardar cambios" : "Crear producto"}
            </Button>
          </div>
        </form>
      </Modal>

      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-[var(--color-bg)]">
            <tr>
              <th className="p-2" />
              <th className="p-2 text-left">Nombre</th>
              <th className="p-2 text-left">Unidad</th>
              <th className="p-2 text-left">Stock</th>
              <th className="p-2 text-left">Disponible</th>
              <th className="p-2" />
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <React.Fragment key={p.id}>
                <tr className="border-t border-[var(--color-border)]">
                  <td className="p-2">
                    {p.imageUrl ? (
                      <img src={p.imageUrl} alt={p.name} className="h-10 w-10 object-cover rounded" />
                    ) : (
                      <div className="h-10 w-10 rounded bg-[var(--color-bg)]" />
                    )}
                  </td>
                  <td className="p-2">{p.name}</td>
                  <td className="p-2">{p.unit}</td>
                  <td className="p-2">{p.stock ?? "Sin control de stock"}</td>
                  <td className="p-2">{p.available ? "Sí" : "No"}</td>
                  <td className="p-2 text-right space-x-3 whitespace-nowrap">
                    <button onClick={() => toggleExpanded(p)} className="text-[var(--color-success)] font-semibold">
                      Presentaciones
                    </button>
                    <button onClick={() => startEdit(p)} className="text-[var(--color-primary)] font-semibold">
                      Editar
                    </button>
                    <button onClick={() => setDeletingProduct(p)} className="text-[var(--color-danger)] font-semibold">
                      Eliminar
                    </button>
                  </td>
                </tr>
                {expandedProductId === p.id && (
                  <tr className="border-t border-[var(--color-border)] bg-[var(--color-bg)]">
                    <td colSpan={6} className="p-3">
                      <form
                        onSubmit={(e) => handlePresentationSubmit(e, p.id)}
                        className="flex flex-wrap gap-2 items-end mb-3"
                      >
                        <input
                          placeholder="Nombre de la presentación"
                          value={presentationForm.name}
                          onChange={(e) => setPresentationForm({ ...presentationForm, name: e.target.value })}
                          required
                          className="border border-[var(--color-border)] rounded-lg px-3 py-2"
                        />
                        <input
                          placeholder="Precio"
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={presentationForm.price}
                          onChange={(e) => setPresentationForm({ ...presentationForm, price: e.target.value })}
                          required
                          className="border border-[var(--color-border)] rounded-lg px-3 py-2"
                        />
                        <input
                          placeholder="Unidades que consume"
                          type="number"
                          step="0.001"
                          min="0.001"
                          value={presentationForm.units}
                          onChange={(e) => setPresentationForm({ ...presentationForm, units: e.target.value })}
                          className="border border-[var(--color-border)] rounded-lg px-3 py-2"
                        />
                        <Button type="submit">{presentationForm.id ? "Guardar" : "Agregar"}</Button>
                        {presentationForm.id && (
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => setPresentationForm(emptyPresentationForm)}
                          >
                            Cancelar
                          </Button>
                        )}
                      </form>
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-left">
                            <th className="p-1">Presentación</th>
                            <th className="p-1">Precio</th>
                            <th className="p-1">Unidades</th>
                            <th className="p-1" />
                          </tr>
                        </thead>
                        <tbody>
                          {presentations.map((pres) => (
                            <tr key={pres.id} className="border-t border-[var(--color-border)]">
                              <td className="p-1">{pres.name}</td>
                              <td className="p-1">Bs. {pres.price}</td>
                              <td className="p-1">{pres.units}</td>
                              <td className="p-1 text-right space-x-3 whitespace-nowrap">
                                <button
                                  onClick={() =>
                                    setPresentationForm({
                                      id: pres.id,
                                      name: pres.name,
                                      price: String(pres.price),
                                      units: String(pres.units),
                                    })
                                  }
                                  className="text-[var(--color-primary)] font-semibold"
                                >
                                  Editar
                                </button>
                                <button
                                  onClick={() => setDeletingPresentationId(pres.id)}
                                  className="text-[var(--color-danger)] font-semibold"
                                >
                                  Eliminar
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </Card>

      <ConfirmModal
        isOpen={!!deletingProduct}
        title="Eliminar producto"
        message={`¿Eliminar "${deletingProduct?.name}"? Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar"
        danger
        onConfirm={confirmDeleteProduct}
        onClose={() => setDeletingProduct(null)}
      />
      <ConfirmModal
        isOpen={deletingPresentationId !== null}
        title="Eliminar presentación"
        message="¿Eliminar esta presentación? Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        danger
        onConfirm={confirmDeletePresentation}
        onClose={() => setDeletingPresentationId(null)}
      />
    </div>
  );
}
