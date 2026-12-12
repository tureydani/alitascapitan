import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { createPresentationSchema } from "@/lib/validation";
import { errorToResponse, serialize } from "@/lib/api";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const productId = searchParams.get("productId");

    const presentations = await prisma.productPresentation.findMany({
      where: productId ? { productId: Number(productId) } : undefined,
      orderBy: { id: "asc" },
    });
    return NextResponse.json(serialize(presentations));
  } catch (err) {
    return errorToResponse(err);
  }
}

export async function POST(req: Request) {
  try {
    await requireSession(["admin", "empleado"]);
    const body = await req.json();
    const data = createPresentationSchema.parse(body);

    const presentation = await prisma.productPresentation.create({ data });
    return NextResponse.json(serialize(presentation), { status: 201 });
  } catch (err) {
    return errorToResponse(err);
  }
}
