import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { createProductSchema } from "@/lib/validation";
import { errorToResponse, serialize } from "@/lib/api";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const page = Math.max(1, Number(searchParams.get("page") ?? 1));
  const pageSize = Math.min(100, Math.max(1, Number(searchParams.get("pageSize") ?? 50)));
  const available = searchParams.get("available");
  const search = searchParams.get("search")?.trim();
  const where = {
    ...(available !== null ? { available: available === "true" } : {}),
    ...(search ? { name: { contains: search, mode: "insensitive" as const } } : {}),
  };

  try {
    const [items, total] = await Promise.all([
      prisma.product.findMany({
        where,
        orderBy: { id: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { presentations: true },
      }),
      prisma.product.count({ where }),
    ]);
    return NextResponse.json(serialize({ items, total, page, pageSize }));
  } catch (err) {
    return errorToResponse(err);
  }
}

export async function POST(req: Request) {
  try {
    await requireSession(["admin", "empleado"]);
    const body = await req.json();
    const data = createProductSchema.parse(body);

    const product = await prisma.product.create({ data });
    return NextResponse.json(serialize(product), { status: 201 });
  } catch (err) {
    return errorToResponse(err);
  }
}
