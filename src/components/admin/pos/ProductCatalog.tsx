"use client";

import { useEffect, useState } from "react";
import { Search, Plus, Drumstick } from "lucide-react";
import { apiFetch } from "@/lib/apiClient";
import { Product, ProductPresentation } from "@/types/product";
import { PresentationPickerModal } from "@/components/admin/pos/PresentationPickerModal";
import { Pagination } from "@/components/ui/Pagination";

const PAGE_SIZE = 20;

export function ProductCatalog({
  onPick,
}: {
  onPick: (product: Product, presentation: ProductPresentation, quantity?: number) => void;
}) {
  const [products, setProducts] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [pickingProduct, setPickingProduct] = useState<Product | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    const params = new URLSearchParams({
      available: "true",
      page: String(page),
      pageSize: String(PAGE_SIZE),
    });
    if (debouncedSearch) params.set("search", debouncedSearch);
    apiFetch<{ items: Product[]; total: number }>(`/api/products?${params.toString()}`).then((d) => {
      setProducts(d.items);
      setTotal(d.total);
    });
  }, [page, debouncedSearch]);

  return (
    <div className="font-pos-body">
      <div className="relative mb-4">
        <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--pos-text-muted)]" />
        <input
          placeholder="Buscar producto..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full bg-[var(--pos-surface)] border-none rounded-2xl pl-11 pr-4 py-3.5 text-[var(--pos-text)] text-base shadow-sm focus:outline-none focus:ring-2 focus:ring-[var(--pos-primary)]"
        />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
        {products.map((p) => {
          const minPrice = p.presentations?.length
            ? Math.min(...p.presentations.map((pres) => pres.price))
            : null;
          return (
            <button
              key={p.id}
              onClick={() => setPickingProduct(p)}
              className="group relative flex flex-col bg-[var(--pos-surface)] rounded-3xl shadow-sm text-left overflow-hidden active:scale-[0.97] transition-transform"
            >
              <div className="flex items-center justify-center h-24 bg-[var(--pos-bg)] transition-colors group-hover:bg-[var(--pos-surface-secondary)]">
                {p.imageUrl ? (
                  <img src={p.imageUrl} alt={p.name} className="h-full w-full object-cover" />
                ) : (
                  <Drumstick size={36} className="text-[var(--pos-accent-bg)]" />
                )}
              </div>
              <div className="p-3 pr-12">
                <p className="font-pos-body font-medium text-[var(--pos-text)] text-sm leading-tight mb-1">
                  {p.name}
                </p>
                <p className="font-pos-display font-semibold text-[var(--pos-text)] text-xl leading-none">
                  {minPrice !== null ? `Bs ${minPrice}` : "—"}
                </p>
              </div>
              <span
                aria-hidden
                className="absolute bottom-3 right-3 flex items-center justify-center w-10 h-10 rounded-full bg-[var(--pos-accent-bg)] text-[var(--pos-accent-text)] shadow-sm"
              >
                <Plus size={20} strokeWidth={2.5} />
              </span>
            </button>
          );
        })}
      </div>

      <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} variant="pos" />

      <PresentationPickerModal
        isOpen={pickingProduct !== null}
        product={pickingProduct}
        onClose={() => setPickingProduct(null)}
        onPick={(product, presentation, quantity) => {
          onPick(product, presentation, quantity);
          setPickingProduct(null);
        }}
      />
    </div>
  );
}
