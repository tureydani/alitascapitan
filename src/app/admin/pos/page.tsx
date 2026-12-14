"use client";

import { useState } from "react";
import { ShoppingCart } from "lucide-react";
import { ProductCatalog } from "@/components/admin/pos/ProductCatalog";
import { CurrentOrderPanel } from "@/components/admin/pos/CurrentOrderPanel";
import { ConfirmOrderModal } from "@/components/admin/pos/ConfirmOrderModal";
import { SlideOver } from "@/components/admin/SlideOver";
import { OrderDetailPanel } from "@/components/admin/OrderDetailPanel";
import { OrderType } from "@/types/admin";
import { PosCartItem } from "@/types/pos";
import { Product, ProductPresentation } from "@/types/product";

export default function PosPage() {
  const [cart, setCart] = useState<PosCartItem[]>([]);
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [guestName, setGuestName] = useState("");
  const [orderType, setOrderType] = useState<OrderType>("para_llevar");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [openOrderId, setOpenOrderId] = useState<number | null>(null);
  const [cartSheetOpen, setCartSheetOpen] = useState(false);

  const pickCustomer = (id: number | null) => {
    setCustomerId(id);
    if (id !== null) setGuestName("");
  };

  const addItem = (product: Product, presentation: ProductPresentation, quantity = 1) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.presentationId === presentation.id);
      if (existing) {
        return prev.map((i) =>
          i.presentationId === presentation.id ? { ...i, quantity: i.quantity + quantity } : i
        );
      }
      return [
        ...prev,
        {
          presentationId: presentation.id,
          productName: product.name,
          presentationName: presentation.name,
          unitPrice: presentation.price,
          quantity,
        },
      ];
    });
  };

  const updateQuantity = (presentationId: number, quantity: number) =>
    setCart((prev) => prev.map((i) => (i.presentationId === presentationId ? { ...i, quantity } : i)));

  const updateNote = (presentationId: number, note: string) =>
    setCart((prev) => prev.map((i) => (i.presentationId === presentationId ? { ...i, note } : i)));

  const removeItem = (presentationId: number) =>
    setCart((prev) => prev.filter((i) => i.presentationId !== presentationId));

  const total = cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const itemCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const orderPanelProps = {
    cart,
    customerId,
    guestName,
    orderType,
    onQuantityChange: updateQuantity,
    onNoteChange: updateNote,
    onRemove: removeItem,
    onPickCustomer: pickCustomer,
    onGuestNameChange: setGuestName,
    onOrderTypeChange: setOrderType,
    onConfirm: () => setConfirmOpen(true),
  };

  return (
    <div className="-m-4 md:-m-6 p-4 md:p-6 bg-[var(--pos-bg)] min-h-[calc(100vh-3rem)]">
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-4 lg:h-[calc(100vh-6rem)]">
        <div className={`lg:overflow-y-auto ${cart.length > 0 ? "pb-24" : ""} lg:pb-0`}>
          <ProductCatalog onPick={addItem} />
        </div>
        <div className="hidden lg:block">
          <CurrentOrderPanel {...orderPanelProps} />
        </div>
      </div>

      {cart.length > 0 && (
        <button
          onClick={() => setCartSheetOpen(true)}
          className="lg:hidden fixed bottom-4 left-4 right-4 z-20 flex items-center justify-between gap-3 rounded-2xl bg-[var(--pos-accent-bg)] text-[var(--pos-accent-text)] px-5 py-4 shadow-lg"
        >
          <span className="flex items-center gap-2 font-pos-body font-semibold">
            <ShoppingCart size={20} />
            {itemCount} {itemCount === 1 ? "item" : "items"}
          </span>
          <span className="font-pos-display font-semibold text-lg">Ver pedido · Bs {total.toFixed(2)}</span>
        </button>
      )}

      <SlideOver isOpen={cartSheetOpen} title="" onClose={() => setCartSheetOpen(false)}>
        <CurrentOrderPanel {...orderPanelProps} />
      </SlideOver>

      <ConfirmOrderModal
        isOpen={confirmOpen}
        cart={cart}
        customerId={customerId}
        guestName={guestName}
        orderType={orderType}
        onClose={() => setConfirmOpen(false)}
        onGuestNameChange={setGuestName}
        onConfirmed={(orderId) => {
          setCart([]);
          setCustomerId(null);
          setGuestName("");
          setOrderType("para_llevar");
          setCartSheetOpen(false);
          setOpenOrderId(orderId);
        }}
      />

      <SlideOver
        isOpen={openOrderId !== null}
        title={openOrderId ? `Pedido #${openOrderId}` : ""}
        onClose={() => setOpenOrderId(null)}
      >
        {openOrderId !== null && <OrderDetailPanel orderId={openOrderId} />}
      </SlideOver>
    </div>
  );
}
