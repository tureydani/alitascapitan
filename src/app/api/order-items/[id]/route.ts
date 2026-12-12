import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { updateOrderItemSchema } from "@/lib/validation";
import { errorToResponse, serialize } from "@/lib/api";

const ITEM_INCLUDE = { presentation: { include: { product: true } } } as const;

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  try {
    await requireSession(["admin", "empleado"]);
    const { id } = await params;
    const item = await prisma.orderItem.findUnique({
      where: { id: Number(id) },
      include: ITEM_INCLUDE,
    });
    if (!item) {
      return NextResponse.json({ error: "Item de pedido no encontrado" }, { status: 404 });
    }
    return NextResponse.json(serialize(item));
  } catch (err) {
    return errorToResponse(err);
  }
}

/** Only quantity/note can be edited; the item_stock trigger syncs the product's stock. */
export async function PUT(req: Request, { params }: Params) {
  try {
    await requireSession(["admin", "empleado"]);
    const { id } = await params;
    const body = await req.json();
    const data = updateOrderItemSchema.parse(body);

    const item = await prisma.orderItem.update({
      where: { id: Number(id) },
      data,
      include: ITEM_INCLUDE,
    });
    return NextResponse.json(serialize(item));
  } catch (err) {
    return errorToResponse(err);
  }
}

/** The item_stock trigger reverses the stock decrement on delete. */
export async function DELETE(_req: Request, { params }: Params) {
  try {
    await requireSession(["admin", "empleado"]);
    const { id } = await params;
    await prisma.orderItem.delete({ where: { id: Number(id) } });
    return NextResponse.json({ message: "Item de pedido eliminado y stock devuelto" });
  } catch (err) {
    return errorToResponse(err);
  }
}
