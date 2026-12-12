import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { salesQuerySchema } from "@/lib/validation";
import { errorToResponse } from "@/lib/api";
import { buildSalesWhere, SALES_FROM } from "@/lib/salesQuery";
import { SalesSummary } from "@/types/admin";
import { Prisma } from "@/generated/prisma/client";

type SummaryRawRow = {
  recaudado: Prisma.Decimal;
  ventas: bigint;
  pendiente: Prisma.Decimal;
  anuladas: bigint;
};

export async function GET(req: Request) {
  try {
    await requireSession(["admin", "empleado"]);
    const { searchParams } = new URL(req.url);
    const query = salesQuerySchema.parse(Object.fromEntries(searchParams));
    const where = buildSalesWhere(query);

    const [row] = await prisma.$queryRaw<SummaryRawRow[]>`
      SELECT
        COALESCE(SUM(ot.paid) FILTER (WHERE o.status <> 'cancelado'), 0) AS recaudado,
        COUNT(*) FILTER (WHERE o.status <> 'cancelado') AS ventas,
        COALESCE(SUM(ot.pending) FILTER (WHERE o.status <> 'cancelado'), 0) AS pendiente,
        COUNT(*) FILTER (WHERE o.status = 'cancelado') AS anuladas
      ${SALES_FROM}
      WHERE ${where}
    `;

    const summary: SalesSummary = {
      recaudado: Number(row.recaudado),
      ventas: Number(row.ventas),
      pendiente: Number(row.pendiente),
      anuladas: Number(row.anuladas),
    };

    return NextResponse.json(summary);
  } catch (err) {
    return errorToResponse(err);
  }
}
