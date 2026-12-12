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
        where.id = asId;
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
