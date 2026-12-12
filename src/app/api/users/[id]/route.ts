import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { updateUserSchema } from "@/lib/validation";
import { errorToResponse, serialize } from "@/lib/api";
import { hashPassword } from "@/lib/auth";

const SAFE_SELECT = { id: true, username: true, role: true };

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  try {
    await requireSession(["admin"]);
    const { id } = await params;
    const user = await prisma.user.findUnique({ where: { id: Number(id) }, select: SAFE_SELECT });
    if (!user) {
      return NextResponse.json({ error: "Usuario no encontrado" }, { status: 404 });
    }
    return NextResponse.json(serialize(user));
  } catch (err) {
    return errorToResponse(err);
  }
}

export async function PUT(req: Request, { params }: Params) {
  try {
    await requireSession(["admin"]);
    const { id } = await params;
    const body = await req.json();
    const { username, password, role } = updateUserSchema.parse(body);

    const user = await prisma.user.update({
      where: { id: Number(id) },
      data: {
        username,
        role,
        ...(password ? { passwordHash: await hashPassword(password) } : {}),
      },
      select: SAFE_SELECT,
    });
    return NextResponse.json(serialize(user));
  } catch (err) {
    return errorToResponse(err);
  }
}

export async function DELETE(_req: Request, { params }: Params) {
  try {
    const session = await requireSession(["admin"]);
    const { id } = await params;
    if (session.userId === Number(id)) {
      return NextResponse.json(
        { error: "No puedes eliminar tu propia cuenta mientras la usas" },
        { status: 400 }
      );
    }
    await prisma.user.delete({ where: { id: Number(id) } });
    return NextResponse.json({ message: "Usuario eliminado correctamente" });
  } catch (err) {
    return errorToResponse(err);
  }
}
