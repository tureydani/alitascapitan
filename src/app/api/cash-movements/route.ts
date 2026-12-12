import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { createCashMovementSchema } from "@/lib/validation";
import { errorToResponse, serialize } from "@/lib/api";

export async function GET(req: Request) {
  try {
    await requireSession(["admin", "empleado"]);
    const { searchParams } = new URL(req.url);
    const cashSessionId = searchParams.get("cashSessionId");

    const movements = await prisma.cashMovement.findMany({
      where: cashSessionId ? { cashSessionId: Number(cashSessionId) } : undefined,
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(serialize(movements));
  } catch (err) {
    return errorToResponse(err);
  }
}

export async function POST(req: Request) {
  try {
    const session = await requireSession(["admin", "empleado"]);
    const body = await req.json();
    const data = createCashMovementSchema.parse(body);

    // cashSessionId is filled in by the cash_move_before trigger from the
    // currently open session, or raises if none is open.
    const movement = await prisma.cashMovement.create({
      data: { ...data, cashSessionId: 0, userId: session.userId },
    });
    return NextResponse.json(serialize(movement), { status: 201 });
  } catch (err) {
    return errorToResponse(err);
  }
}
