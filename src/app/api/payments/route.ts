import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { createPaymentSchema } from "@/lib/validation";
import { errorToResponse, serialize } from "@/lib/api";

export async function GET(req: Request) {
  try {
    await requireSession(["admin", "empleado"]);
    const { searchParams } = new URL(req.url);
    const orderId = searchParams.get("orderId");
    const method = searchParams.get("method");
    const from = searchParams.get("from");
    const to = searchParams.get("to");
    const page = Math.max(1, Number(searchParams.get("page") ?? 1));
    const pageSize = Math.min(100, Math.max(1, Number(searchParams.get("pageSize") ?? 50)));

    const fromDate = from ? new Date(from) : null;
    const toDate = to ? new Date(to) : null;
    const paidAt: { gte?: Date; lte?: Date } = {};
    if (fromDate && !isNaN(fromDate.getTime())) paidAt.gte = fromDate;
    if (toDate && !isNaN(toDate.getTime())) paidAt.lte = toDate;

    const where = {
      ...(orderId ? { orderId: Number(orderId) } : {}),
      ...(method ? { method: method as "efectivo" | "tarjeta" | "qr" } : {}),
      ...(Object.keys(paidAt).length > 0 ? { paidAt } : {}),
    };

    const [items, total] = await Promise.all([
      prisma.payment.findMany({
        where,
        orderBy: { id: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.payment.count({ where }),
    ]);
    return NextResponse.json(serialize({ items, total, page, pageSize }));
  } catch (err) {
    return errorToResponse(err);
  }
}

export async function POST(req: Request) {
  try {
    const session = await requireSession(["admin", "empleado"]);
    const body = await req.json();
    const data = createPaymentSchema.parse(body);

    const openSession = await prisma.cashSession.findFirst({ where: { closedAt: null } });
    if (!openSession) {
      return NextResponse.json(
        { error: "No hay una jornada de caja abierta" },
        { status: 400 }
      );
    }

    // cashSessionId is overwritten by the payment_before trigger with the
    // currently open session's id regardless of what's sent here.
    const payment = await prisma.payment.create({
      data: { ...data, cashSessionId: openSession.id, userId: session.userId },
    });
    return NextResponse.json(serialize(payment), { status: 201 });
  } catch (err) {
    return errorToResponse(err);
  }
}
