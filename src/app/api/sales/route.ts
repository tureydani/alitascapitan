import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { salesQuerySchema } from "@/lib/validation";
import { errorToResponse } from "@/lib/api";
import { buildSalesWhere, SALES_FROM } from "@/lib/salesQuery";
import { OrderStatus, PaymentMethod, SaleRow, SaleStatus } from "@/types/admin";
import { Prisma } from "@/generated/prisma/client";

type SalesRawRow = {
  orderId: number;
  refDate: Date;
  customerName: string;
  methods: PaymentMethod[];
  total: Prisma.Decimal;
  discount: Prisma.Decimal;
  paid: Prisma.Decimal;
  pending: Prisma.Decimal;
  status: OrderStatus;
};

function deriveSaleStatus(status: OrderStatus, paid: number, pending: number): SaleStatus {
  if (status === "cancelado") return "anulado";
  if (pending === 0) return "pagado";
  if (paid === 0) return "pendiente";
  return "parcial";
}

export async function GET(req: Request) {
  try {
    await requireSession(["admin", "empleado"]);
    const { searchParams } = new URL(req.url);
    const query = salesQuerySchema.parse(Object.fromEntries(searchParams));
    const where = buildSalesWhere(query);

    const rows = await prisma.$queryRaw<SalesRawRow[]>`
      SELECT o.id AS "orderId",
             COALESCE(fp.first_paid_at, o.cancelled_at) AS "refDate",
             COALESCE(c.name, o.guest_name, 'Cliente ocasional') AS "customerName",
             COALESCE(pm.methods, ARRAY[]::text[]) AS methods,
             ot.total, o.discount, ot.paid, ot.pending, o.status
      ${SALES_FROM}
      WHERE ${where}
      ORDER BY COALESCE(fp.first_paid_at, o.cancelled_at) DESC
      LIMIT ${query.pageSize} OFFSET ${(query.page - 1) * query.pageSize}
    `;

    const [{ count }] = await prisma.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*) AS count
      ${SALES_FROM}
      WHERE ${where}
    `;

    const items: SaleRow[] = rows.map((r) => {
      // `ot.total` es el bruto (suma de items); "Monto" debe mostrar lo que
      // el cliente realmente debe, neto del descuento del pedido — lo mismo
      // que `ot.pending` ya usa internamente.
      const total = Number(r.total) - Number(r.discount);
      const paid = Number(r.paid);
      const pending = Number(r.pending);
      return {
        orderId: r.orderId,
        refDate: r.refDate.toISOString(),
        customerName: r.customerName,
        methods: r.methods,
        total,
        paid,
        pending,
        status: deriveSaleStatus(r.status, paid, pending),
      };
    });

    return NextResponse.json({
      items,
      total: Number(count),
      page: query.page,
      pageSize: query.pageSize,
    });
  } catch (err) {
    return errorToResponse(err);
  }
}
