"use client";

import { useState } from "react";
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

  return (
    <div className="-m-4 md:-m-6 p-4 md:p-6 bg-[var(--pos-bg)] min-h-[calc(100vh-3rem)]">
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-4 h-[calc(100vh-6rem)]">
        <div className="overflow-y-auto">
          <ProductCatalog onPick={addItem} />
        </div>
        <CurrentOrderPanel
          cart={cart}
          customerId={customerId}
          guestName={guestName}
          orderType={orderType}
          onQuantityChange={updateQuantity}
          onNoteChange={updateNote}
          onRemove={removeItem}
          onPickCustomer={pickCustomer}
          onGuestNameChange={setGuestName}
          onOrderTypeChange={setOrderType}
          onConfirm={() => setConfirmOpen(true)}
        />
      </div>

      <ConfirmOrderModal
        isOpen={confirmOpen}
        cart={cart}
        customerId={customerId}
        guestName={guestName}
        orderType={orderType}
        onClose={() => setConfirmOpen(false)}
        onConfirmed={(orderId) => {
          setCart([]);
          setCustomerId(null);
          setGuestName("");
          setOrderType("para_llevar");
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
