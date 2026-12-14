import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSession, HttpError } from "@/lib/session";
import { updateOrderSchema, updateOrderDetailsSchema } from "@/lib/validation";
import { errorToResponse, serialize } from "@/lib/api";
import { Prisma } from "@/generated/prisma/client";

const ORDER_INCLUDE = {
  customer: true,
  orderItems: { include: { presentation: { include: { product: true } } } },
  payments: true,
  cashSession: { select: { openedAt: true } },
} as const;

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  try {
    await requireSession(["admin", "empleado"]);
    const { id } = await params;
    const order = await prisma.order.findUnique({
      where: { id: Number(id) },
      include: ORDER_INCLUDE,
    });
    if (!order) {
      return NextResponse.json({ error: "Orden no encontrada" }, { status: 404 });
    }
    return NextResponse.json(serialize(order));
  } catch (err) {
    return errorToResponse(err);
  }
}

export async function PUT(req: Request, { params }: Params) {
  try {
    const session = await requireSession(["admin", "empleado"]);
    const { id } = await params;
    const body = await req.json();
    const data = updateOrderSchema.parse(body);

    // Todo lo que depende del status actual del pedido se decide DENTRO de
    // la transacción, después de tomar el lock — nunca sobre una lectura
    // previa. Leer el status antes del lock (y decidir la rama según esa
    // lectura) deja una ventana donde un `PUT` concurrente (p.ej. marcar
    // "entregado") puede cambiar el status real entre la lectura y el
    // `update`; este código anularía entonces un pedido ya entregado por la
    // rama "normal" (sin jornada de caja, sin egreso, sin el chequeo de
    // admin con el monto correcto).
    const order = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM orders WHERE id = ${Number(id)} FOR UPDATE`;

      const existing = await tx.order.findUnique({
        where: { id: Number(id) },
        select: { status: true },
      });
      if (!existing) {
        throw new HttpError("Orden no encontrada", 404);
      }

      // Anulación completa de una venta ya entregada: nunca se anulan los
      // pagos originales (son el historial real de lo cobrado); en vez de
      // eso se revierte el pedido (el trigger order_cancel revierte el stock
      // solo) y se registra un egreso de caja por el monto cobrado.
      if (existing.status === "entregado" && data.status === "cancelado") {
        await requireSession(["admin"]);

        const openSession = await tx.cashSession.findFirst({ where: { closedAt: null } });
        if (!openSession) {
          throw new HttpError("No hay una jornada de caja abierta", 400);
        }

        const paidAgg = await tx.payment.aggregate({
          where: { orderId: Number(id), voidedAt: null },
          _sum: { amount: true },
        });
        const paid = paidAgg._sum.amount ?? 0;

        const updated = await tx.order.update({
          where: { id: Number(id) },
          data: { status: "cancelado", cancelReason: data.cancelReason, cancelledBy: session.userId },
          include: ORDER_INCLUDE,
        });

        if (Number(paid) > 0) {
          // cashSessionId lo completa el trigger cash_move_before con la jornada abierta.
          await tx.cashMovement.create({
            data: {
              type: "egreso",
              amount: paid,
              reason: `Anulación venta #${id}: ${data.cancelReason}`,
              userId: session.userId,
              cashSessionId: 0,
            },
          });
        }

        return updated;
      }

      if (data.status === "entregado") {
        const pendingRows = await tx.$queryRaw<{ pending: Prisma.Decimal }[]>`
          SELECT pending FROM order_totals WHERE order_id = ${Number(id)}
        `;
        const pending = pendingRows.length ? Number(pendingRows[0].pending) : 0;
        if (pending > 0) {
          throw new HttpError("No se puede entregar un pedido con saldo pendiente", 400);
        }
      }

      return tx.order.update({
        where: { id: Number(id) },
        data:
          data.status === "cancelado"
            ? { status: data.status, cancelReason: data.cancelReason, cancelledBy: session.userId }
            : { status: data.status },
        include: ORDER_INCLUDE,
      });
    });

    return NextResponse.json(serialize(order));
  } catch (err) {
    return errorToResponse(err);
  }
}

export async function PATCH(req: Request, { params }: Params) {
  try {
    await requireSession(["admin", "empleado"]);
    const { id } = await params;
    const body = await req.json();
    const data = updateOrderDetailsSchema.parse(body);

    const existing = await prisma.order.findUnique({
      where: { id: Number(id) },
      include: { payments: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Orden no encontrada" }, { status: 404 });
    }
    if (data.guestName !== undefined && existing.customerId !== null) {
      return NextResponse.json(
        { error: "El pedido tiene un cliente registrado asignado" },
        { status: 400 }
      );
    }
    const hasActivePayments = existing.payments.some((p) => !p.voidedAt);
    if (existing.status !== "en_preparacion" || hasActivePayments) {
      return NextResponse.json(
        { error: "Solo se puede editar el pedido antes de registrar pagos" },
        { status: 400 }
      );
    }

    const order = await prisma.order.update({
      where: { id: Number(id) },
      data: {
        ...(data.guestName !== undefined && { guestName: data.guestName }),
        ...(data.orderType !== undefined && { orderType: data.orderType }),
        ...(data.discount !== undefined && { discount: data.discount }),
      },
      include: ORDER_INCLUDE,
    });
    return NextResponse.json(serialize(order));
  } catch (err) {
    return errorToResponse(err);
  }
}
