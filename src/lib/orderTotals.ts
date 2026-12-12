import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";

/** Reads the `pending` balance for an order from the `order_totals` view. */
export async function getOrderPending(orderId: number): Promise<number> {
  const rows = await prisma.$queryRaw<{ pending: Prisma.Decimal }[]>`
    SELECT pending FROM order_totals WHERE order_id = ${orderId}
  `;
  if (rows.length === 0) return 0;
  return Number(rows[0].pending);
}
