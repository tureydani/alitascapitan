import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { updatePresentationSchema } from "@/lib/validation";
import { errorToResponse, serialize } from "@/lib/api";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  try {
    const { id } = await params;
    const presentation = await prisma.productPresentation.findUnique({
      where: { id: Number(id) },
    });
    if (!presentation) {
      return NextResponse.json({ error: "Presentación no encontrada" }, { status: 404 });
    }
    return NextResponse.json(serialize(presentation));
  } catch (err) {
    return errorToResponse(err);
  }
}

export async function PUT(req: Request, { params }: Params) {
  try {
    await requireSession(["admin", "empleado"]);
    const { id } = await params;
    const body = await req.json();
    const data = updatePresentationSchema.parse(body);

    const presentation = await prisma.productPresentation.update({
      where: { id: Number(id) },
      data,
    });
    return NextResponse.json(serialize(presentation));
  } catch (err) {
    return errorToResponse(err);
  }
}

export async function DELETE(_req: Request, { params }: Params) {
  try {
    await requireSession(["admin", "empleado"]);
    const { id } = await params;
    await prisma.productPresentation.delete({ where: { id: Number(id) } });
    return NextResponse.json({ message: "Presentación eliminada correctamente" });
  } catch (err) {
    return errorToResponse(err);
  }
}
