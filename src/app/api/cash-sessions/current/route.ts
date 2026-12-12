import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { errorToResponse, serialize } from "@/lib/api";

export async function GET() {
  try {
    await requireSession(["admin", "empleado"]);
    const session = await prisma.cashSession.findFirst({ where: { closedAt: null } });
    return NextResponse.json(serialize({ session }));
  } catch (err) {
    return errorToResponse(err);
  }
}
