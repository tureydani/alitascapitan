import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { createOrderItemSchema } from "@/lib/validation";
import { errorToResponse, serialize } from "@/lib/api";

const ITEM_INCLUDE = { presentation: { include: { product: true } } } as const;

export async function GET(req: Request) {
  try {
    await requireSession(["admin", "empleado"]);
    const { searchParams } = new URL(req.url);
    const orderId = searchParams.get("orderId");

    const items = await prisma.orderItem.findMany({
      where: orderId ? { orderId: Number(orderId) } : undefined,
      include: ITEM_INCLUDE,
      orderBy: { id: "desc" },
    });
    return NextResponse.json(serialize(items));
  } catch (err) {
    return errorToResponse(err);
  }
}

export async function POST(req: Request) {
  try {
    await requireSession(["admin", "empleado"]);
    const body = await req.json();
    const data = createOrderItemSchema.parse(body);

    // unitPrice/units are not accepted from the client — the item_before
    // trigger fills them in from the presentation's current price/units.
    const item = await prisma.orderItem.create({ data, include: ITEM_INCLUDE });
    return NextResponse.json(serialize(item), { status: 201 });
  } catch (err) {
    return errorToResponse(err);
  }
}
