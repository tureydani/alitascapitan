import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { cashSessionOpenSchema } from "@/lib/validation";
import { errorToResponse, serialize } from "@/lib/api";

export async function GET() {
  try {
    await requireSession(["admin", "empleado"]);
    const sessions = await prisma.cashSession.findMany({ orderBy: { openedAt: "desc" } });
    return NextResponse.json(serialize(sessions));
  } catch (err) {
    return errorToResponse(err);
  }
}

export async function POST(req: Request) {
  try {
    const session = await requireSession(["admin"]);
    const body = await req.json();
    const data = cashSessionOpenSchema.parse(body);

    const cashSession = await prisma.cashSession.create({
      data: { ...data, openedBy: session.userId },
    });
    return NextResponse.json(serialize(cashSession), { status: 201 });
  } catch (err) {
    return errorToResponse(err);
  }
}
