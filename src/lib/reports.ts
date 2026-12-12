import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";

export type SalesReportRow = {
  day: string;
  orders: number;
  total: number;
  paid: number;
  pending: number;
};

type SalesReportRawRow = {
  day: Date;
  orders: bigint;
  total: Prisma.Decimal;
  paid: Prisma.Decimal;
  pending: Prisma.Decimal;
};

/** Aggregates the `order_totals` view by day between `from` and `to` (inclusive). */
export async function getSalesReport(from: Date, to: Date): Promise<SalesReportRow[]> {
  const rows = await prisma.$queryRaw<SalesReportRawRow[]>`
    SELECT date_trunc('day', created_at) AS day,
           COUNT(*) AS orders,
           COALESCE(SUM(total), 0) AS total,
           COALESCE(SUM(paid), 0) AS paid,
           COALESCE(SUM(pending), 0) AS pending
      FROM order_totals
     WHERE created_at >= ${from} AND created_at <= ${to}
     GROUP BY day
     ORDER BY day
  `;
  return rows.map((r) => ({
    day: r.day.toISOString().slice(0, 10),
    orders: Number(r.orders),
    total: Number(r.total),
    paid: Number(r.paid),
    pending: Number(r.pending),
  }));
}
