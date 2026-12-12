import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { HttpError, requireSession } from "@/lib/session";
import { voidPaymentSchema } from "@/lib/validation";
import { errorToResponse, serialize } from "@/lib/api";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  try {
    await requireSession(["admin", "empleado"]);
    const { id } = await params;
    const payment = await prisma.payment.findUnique({ where: { id: Number(id) } });
    if (!payment) {
      return NextResponse.json({ error: "Pago no encontrado" }, { status: 404 });
    }
    return NextResponse.json(serialize(payment));
  } catch (err) {
    return errorToResponse(err);
  }
}

/** Voiding is the only mutation allowed on a payment (payment_before enforces it, admin-only). */
export async function PUT(req: Request, { params }: Params) {
  try {
    const session = await requireSession(["admin"]);
    const { id } = await params;
    const body = await req.json();
    const data = voidPaymentSchema.parse(body);

    const payment = await prisma.$transaction(async (tx) => {
      // Bloquea la fila del pedido antes de leer su estado, para serializar
      // con una anulación de venta post-entrega concurrente sobre el mismo pedido.
      await tx.$executeRaw`SELECT id FROM orders WHERE id = (SELECT order_id FROM payments WHERE id = ${Number(id)}) FOR UPDATE`;

      const existing = await tx.payment.findUnique({
        where: { id: Number(id) },
        include: { order: true },
      });
      if (!existing) {
        throw new HttpError("Pago no encontrado", 404);
      }
      if (existing.order.status === "entregado") {
        throw new HttpError("No se puede anular un pago de un pedido ya entregado", 400);
      }

      return tx.payment.update({
        where: { id: Number(id) },
        data: { ...data, voidedBy: session.userId },
      });
    });
    return NextResponse.json(serialize(payment));
  } catch (err) {
    return errorToResponse(err);
  }
}
