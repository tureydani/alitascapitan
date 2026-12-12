import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { createUserSchema } from "@/lib/validation";
import { errorToResponse, serialize } from "@/lib/api";
import { hashPassword } from "@/lib/auth";

const SAFE_SELECT = { id: true, username: true, role: true };

export async function GET() {
  try {
    await requireSession(["admin"]);
    const users = await prisma.user.findMany({ select: SAFE_SELECT, orderBy: { id: "asc" } });
    return NextResponse.json(serialize(users));
  } catch (err) {
    return errorToResponse(err);
  }
}

export async function POST(req: Request) {
  try {
    await requireSession(["admin"]);
    const body = await req.json();
    const { username, password, role } = createUserSchema.parse(body);

    const passwordHash = await hashPassword(password);
    const user = await prisma.user.create({
      data: { username, passwordHash, role },
      select: SAFE_SELECT,
    });
    return NextResponse.json(serialize(user), { status: 201 });
  } catch (err) {
    return errorToResponse(err);
  }
}
