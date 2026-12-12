import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { updateProductSchema } from "@/lib/validation";
import { errorToResponse, serialize } from "@/lib/api";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  try {
    const { id } = await params;
    const product = await prisma.product.findUnique({
      where: { id: Number(id) },
      include: { presentations: true },
    });
    if (!product) {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    }
    return NextResponse.json(serialize(product));
  } catch (err) {
    return errorToResponse(err);
  }
}

export async function PUT(req: Request, { params }: Params) {
  try {
    await requireSession(["admin", "empleado"]);
    const { id } = await params;
    const body = await req.json();
    const data = updateProductSchema.parse(body);

    const product = await prisma.product.update({
      where: { id: Number(id) },
      data,
    });
    return NextResponse.json(serialize(product));
  } catch (err) {
    return errorToResponse(err);
  }
}

export async function DELETE(_req: Request, { params }: Params) {
  try {
    await requireSession(["admin", "empleado"]);
    const { id } = await params;
    await prisma.product.delete({ where: { id: Number(id) } });
    return NextResponse.json({ message: "Producto eliminado correctamente" });
  } catch (err) {
    return errorToResponse(err);
  }
}
