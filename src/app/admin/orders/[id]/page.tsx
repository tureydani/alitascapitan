"use client";

import { useParams } from "next/navigation";
import { OrderDetailPanel } from "@/components/admin/OrderDetailPanel";

export default function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  return <OrderDetailPanel orderId={Number(id)} />;
}
