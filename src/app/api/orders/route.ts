import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { createOrderSchema, orderStatusEnum } from "@/lib/validation";
import { errorToResponse, serialize } from "@/lib/api";
import { Prisma } from "@/generated/prisma/client";

const ORDER_INCLUDE = {
  customer: true,
  orderItems: { include: { presentation: { include: { product: true } } } },
  payments: true,
  cashSession: { select: { openedAt: true } },
} as const;

export async function GET(req: Request) {
  try {
    await requireSession(["admin", "empleado"]);

    const { searchParams } = new URL(req.url);
    const page = Math.max(1, Number(searchParams.get("page") ?? 1));
    const pageSize = Math.min(100, Math.max(1, Number(searchParams.get("pageSize") ?? 50)));
    const statusParam = orderStatusEnum.safeParse(searchParams.get("status"));
    const search = searchParams.get("search")?.trim();

    const where: Prisma.OrderWhereInput = {};
    if (statusParam.success) where.status = statusParam.data;
    if (search) {
      const asId = Number(search);
      if (Number.isInteger(asId) && String(asId) === search) {
        // dailyNumber se reinicia en cada jornada de caja, así que no es
        // único entre jornadas: sin acotarlo, buscar "3" traería también el
        // 3er pedido de cualquier jornada pasada, no solo el de hoy. Se
        // limita a la jornada abierta (lo que el cajero entiende por "el
        // pedido 3 de hoy"); si no hay jornada abierta, solo se busca por id.
        const openSession = await prisma.cashSession.findFirst({ where: { closedAt: null } });
        where.OR = openSession
          ? [{ id: asId }, { dailyNumber: asId, cashSessionId: openSession.id }]
          : [{ id: asId }];
      } else {
        where.OR = [
          { guestName: { contains: search, mode: "insensitive" } },
          { customer: { name: { contains: search, mode: "insensitive" } } },
        ];
      }
    }

    const [items, total] = await Promise.all([
      prisma.order.findMany({
        where,
        orderBy: { id: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: ORDER_INCLUDE,
      }),
      prisma.order.count({ where }),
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
    const { items, ...orderData } = createOrderSchema.parse(body);

    // Si el negocio desactivó la gestión de estados (se guía con papel),
    // el pedido nace directamente "entregado" en vez de "en_preparacion",
    // sin exigir que ya esté pagado — el cobro, si corresponde, se
    // registra aparte.
    const settings = await prisma.settings.findUnique({ where: { id: 1 } });

    // Order and items are created in one transaction so a failure while
    // inserting items (e.g. an unavailable product) rolls back the order
    // too — orders can never be deleted (DB trigger), so an order that
    // slipped through without items would stay stuck empty forever.
    const order = await prisma.$transaction(async (tx) => {
      const created = await tx.order.create({
        data: { ...orderData, userId: session.userId },
      });
      await tx.orderItem.createMany({
        data: items.map((item) => ({ ...item, orderId: created.id })),
      });
      // Un pedido nuevo siempre nace "en_preparacion" (lo exige un trigger de
      // base de datos); si corresponde entregarlo de inmediato, se hace con
      // un segundo update, la misma transición que usa "Marcar entregado".
      if (settings?.autoDeliverOrders) {
        await tx.order.update({ where: { id: created.id }, data: { status: "entregado" } });
      }
      return tx.order.findUniqueOrThrow({
        where: { id: created.id },
        include: ORDER_INCLUDE,
      });
    });
    return NextResponse.json(serialize(order), { status: 201 });
  } catch (err) {
    return errorToResponse(err);
  }
}
