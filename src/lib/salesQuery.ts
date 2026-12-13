import { Prisma } from "@/generated/prisma/client";
import { PaymentMethod, SaleStatus } from "@/types/admin";

export type SalesFilters = {
  search?: string;
  from?: string;
  to?: string;
  method?: PaymentMethod;
  saleStatus?: SaleStatus;
  cashSessionId?: number;
};

/**
 * Fragmento SQL para usar después de `WHERE` en consultas sobre
 * `order_totals ot JOIN orders o ON o.id = ot.order_id` con un
 * `LEFT JOIN customers c` y un `LEFT JOIN LATERAL (SELECT MIN(paid_at) AS
 * first_paid_at FROM payments WHERE order_id = o.id) fp ON true`.
 */
export function buildSalesWhere(filters: SalesFilters): Prisma.Sql {
  const conditions: Prisma.Sql[] = [
    Prisma.sql`(EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id) OR o.status = 'cancelado')`,
  ];

  if (filters.search) {
    const search = filters.search.trim();
    const asId = Number(search);
    if (Number.isInteger(asId) && String(asId) === search) {
      conditions.push(Prisma.sql`o.id = ${asId}`);
    } else {
      conditions.push(
        Prisma.sql`(c.name ILIKE ${"%" + search + "%"} OR o.guest_name ILIKE ${"%" + search + "%"})`
      );
    }
  }

  if (filters.from) {
    conditions.push(Prisma.sql`COALESCE(fp.first_paid_at, o.cancelled_at) >= ${new Date(filters.from)}`);
  }

  if (filters.to) {
    // `to` is sent as an exclusive upper-bound instant (start of the day
    // after the user's selected end date, in their local timezone) — see
    // src/app/admin/sales/page.tsx. `<` keeps that day's own sales included
    // regardless of the server's timezone.
    conditions.push(Prisma.sql`COALESCE(fp.first_paid_at, o.cancelled_at) < ${new Date(filters.to)}`);
  }

  if (filters.method) {
    conditions.push(
      Prisma.sql`EXISTS (SELECT 1 FROM payments pm WHERE pm.order_id = o.id AND pm.method = ${filters.method}::"PaymentMethod" AND pm.voided_at IS NULL)`
    );
  }

  if (filters.cashSessionId) {
    // "Caja actual": solo ventas con un pago registrado en esa jornada de caja.
    conditions.push(
      Prisma.sql`EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.cash_session_id = ${filters.cashSessionId})`
    );
  }

  if (filters.saleStatus) {
    switch (filters.saleStatus) {
      case "anulado":
        conditions.push(Prisma.sql`o.status = 'cancelado'`);
        break;
      case "pagado":
        conditions.push(Prisma.sql`o.status <> 'cancelado' AND ot.pending = 0`);
        break;
      case "pendiente":
        conditions.push(Prisma.sql`o.status <> 'cancelado' AND ot.paid = 0`);
        break;
      case "parcial":
        conditions.push(Prisma.sql`o.status <> 'cancelado' AND ot.paid > 0 AND ot.pending > 0`);
        break;
    }
  }

  return Prisma.join(conditions, " AND ");
}

/** `FROM`/`JOIN` compartido por `GET /api/sales` y `GET /api/reports/sales-summary`. */
export const SALES_FROM = Prisma.sql`
  FROM order_totals ot
  JOIN orders o ON o.id = ot.order_id
  LEFT JOIN customers c ON c.id = o.customer_id
  LEFT JOIN LATERAL (SELECT MIN(paid_at) AS first_paid_at FROM payments WHERE order_id = o.id) fp ON true
  LEFT JOIN LATERAL (SELECT array_agg(DISTINCT method::text) AS methods FROM payments WHERE order_id = o.id AND voided_at IS NULL) pm ON true
`;
