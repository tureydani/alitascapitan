import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { cashSessionCloseSchema } from "@/lib/validation";
import { errorToResponse, serialize } from "@/lib/api";
import { getCashSummary } from "@/lib/cashSummary";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  try {
    await requireSession(["admin", "empleado"]);
    const { id } = await params;
    const session = await prisma.cashSession.findUnique({ where: { id: Number(id) } });
    if (!session) {
      return NextResponse.json({ error: "Jornada de caja no encontrada" }, { status: 404 });
    }
    const summary = await getCashSummary(Number(id));
    return NextResponse.json(serialize({ ...session, summary }));
  } catch (err) {
    return errorToResponse(err);
  }
}

export async function PUT(req: Request, { params }: Params) {
  try {
    const session = await requireSession(["admin"]);
    const { id } = await params;
    const body = await req.json();
    const data = cashSessionCloseSchema.parse(body);

    const cashSession = await prisma.cashSession.update({
      where: { id: Number(id) },
      data: { ...data, closedBy: session.userId },
    });
    return NextResponse.json(serialize(cashSession));
  } catch (err) {
    return errorToResponse(err);
  }
}
