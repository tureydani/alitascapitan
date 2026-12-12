import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { bulkOrderItemsSchema } from "@/lib/validation";
import { errorToResponse, serialize } from "@/lib/api";

export async function POST(req: Request) {
  try {
    await requireSession(["admin", "empleado"]);
    const body = await req.json();
    const { items } = bulkOrderItemsSchema.parse(body);

    const results = await prisma.$transaction(
      items.map((item) =>
        prisma.orderItem.create({
          data: item,
          include: { presentation: { include: { product: true } } },
        })
      )
    );
    return NextResponse.json(serialize(results), { status: 201 });
  } catch (err) {
    return errorToResponse(err);
  }
}
