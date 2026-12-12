import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { updateSettingsSchema } from "@/lib/validation";
import { errorToResponse, serialize } from "@/lib/api";

// Single-row table (id = 1, enforced by a DB check constraint). GET is open
// to any logged-in role because the POS and order screens need it to know
// whether/how to print a receipt; only admins can change it.
export async function GET() {
  try {
    await requireSession(["admin", "empleado"]);
    const settings = await prisma.settings.upsert({
      where: { id: 1 },
      update: {},
      create: { id: 1 },
    });
    return NextResponse.json(serialize(settings));
  } catch (err) {
    return errorToResponse(err);
  }
}

export async function PUT(req: Request) {
  try {
    await requireSession(["admin"]);
    const body = await req.json();
    const data = updateSettingsSchema.parse(body);

    const settings = await prisma.settings.upsert({
      where: { id: 1 },
      update: data,
      create: { id: 1, ...data },
    });
    return NextResponse.json(serialize(settings));
  } catch (err) {
    return errorToResponse(err);
  }
}
