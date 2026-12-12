"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Product, ProductPresentation } from "@/types/product";

export function PresentationPickerModal({
  isOpen,
  product,
  onClose,
  onPick,
}: {
  isOpen: boolean;
  product: Product | null;
  onClose: () => void;
  onPick: (product: Product, presentation: ProductPresentation, quantity?: number) => void;
}) {
  // Keyed by presentation id, which is unique across products, so stale
  // entries from a previously picked product never collide with a new one.
  const [quantities, setQuantities] = useState<Record<number, number>>({});

  const getQuantity = (presentationId: number) => quantities[presentationId] ?? 1;

  const changeQuantity = (presentationId: number, delta: number) =>
    setQuantities((prev) => ({
      ...prev,
      [presentationId]: Math.max(1, (prev[presentationId] ?? 1) + delta),
    }));

  return (
    <Modal isOpen={isOpen} title={product ? product.name : ""} onClose={onClose}>
      <div className="font-pos-body flex flex-col gap-3">
        {product?.imageUrl && (
          <img
            src={product.imageUrl}
            alt={product.name}
            className="h-24 w-full object-cover rounded-xl"
          />
        )}
        {(product?.presentations ?? []).map((pres) => {
          const quantity = getQuantity(pres.id);
          const total = pres.price * quantity;
          return (
            <div
              key={pres.id}
              className="flex flex-col gap-2 rounded-2xl border border-[var(--pos-border)] p-3"
            >
              <div className="flex items-center justify-between">
                <span className="font-medium text-[var(--pos-text)]">{pres.name}</span>
                <span className="text-sm text-[var(--pos-text-muted)]">Bs {pres.price} c/u</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => changeQuantity(pres.id, -1)}
                  aria-label={`Quitar una unidad de ${pres.name}`}
                  className="w-12 h-12 flex items-center justify-center rounded-xl border border-[var(--pos-border)] text-[var(--pos-text)] active:scale-[0.96] transition-transform"
                >
                  <Minus size={18} />
                </button>
                <span className="w-10 text-center font-pos-display font-semibold text-[var(--pos-text)] text-lg">
                  {quantity}
                </span>
                <button
                  onClick={() => changeQuantity(pres.id, 1)}
                  aria-label={`Agregar una unidad de ${pres.name}`}
                  className="w-12 h-12 flex items-center justify-center rounded-xl border border-[var(--pos-border)] text-[var(--pos-text)] active:scale-[0.96] transition-transform"
                >
                  <Plus size={18} />
                </button>
                <button
                  onClick={() => {
                    if (!product) return;
                    onPick(product, pres, quantity);
                    setQuantities((prev) => ({ ...prev, [pres.id]: 1 }));
                  }}
                  className="flex-1 h-12 flex items-center justify-center rounded-xl bg-[var(--pos-accent-bg)] font-pos-display font-semibold text-[var(--pos-accent-text)] active:scale-[0.98] transition-transform"
                >
                  Agregar · Bs {total.toFixed(2)}
                </button>
              </div>
            </div>
          );
        })}
        {product && (product.presentations ?? []).length === 0 && (
          <p className="text-sm text-[var(--pos-text-muted)]">Este producto no tiene presentaciones.</p>
        )}
      </div>
    </Modal>
  );
}
