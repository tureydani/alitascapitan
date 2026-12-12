import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { updateCustomerSchema } from "@/lib/validation";
import { errorToResponse, serialize } from "@/lib/api";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  try {
    await requireSession(["admin", "empleado"]);
    const { id } = await params;
    const customer = await prisma.customer.findUnique({ where: { id: Number(id) } });
    if (!customer) {
      return NextResponse.json({ error: "Cliente no encontrado" }, { status: 404 });
    }
    return NextResponse.json(serialize(customer));
  } catch (err) {
    return errorToResponse(err);
  }
}

export async function PUT(req: Request, { params }: Params) {
  try {
    await requireSession(["admin", "empleado"]);
    const { id } = await params;
    const body = await req.json();
    const data = updateCustomerSchema.parse(body);

    const customer = await prisma.customer.update({ where: { id: Number(id) }, data });
    return NextResponse.json(serialize(customer));
  } catch (err) {
    return errorToResponse(err);
  }
}

export async function DELETE(_req: Request, { params }: Params) {
  try {
    await requireSession(["admin", "empleado"]);
    const { id } = await params;
    await prisma.customer.delete({ where: { id: Number(id) } });
    return NextResponse.json({ message: "Cliente eliminado correctamente" });
  } catch (err) {
    return errorToResponse(err);
  }
}
