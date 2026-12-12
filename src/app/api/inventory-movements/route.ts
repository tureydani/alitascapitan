import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { createInventoryMovementSchema } from "@/lib/validation";
import { errorToResponse, serialize } from "@/lib/api";

export async function GET(req: Request) {
  try {
    await requireSession(["admin", "empleado"]);
    const { searchParams } = new URL(req.url);
    const productId = searchParams.get("productId");

    const movements = await prisma.inventoryMovement.findMany({
      where: productId ? { productId: Number(productId) } : undefined,
      orderBy: { createdAt: "desc" },
      include: { user: { select: { id: true, username: true } } },
    });
    return NextResponse.json(serialize(movements));
  } catch (err) {
    return errorToResponse(err);
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const data = createInventoryMovementSchema.parse(body);

    // require_admin() in the DB would reject this anyway, but a clean 403
    // here is friendlier than the trigger's own message for this one case.
    const session = await requireSession(
      data.type === "ajuste" ? ["admin"] : ["admin", "empleado"]
    );

    const movement = await prisma.inventoryMovement.create({
      data: { ...data, userId: session.userId },
    });
    return NextResponse.json(serialize(movement), { status: 201 });
  } catch (err) {
    return errorToResponse(err);
  }
}
