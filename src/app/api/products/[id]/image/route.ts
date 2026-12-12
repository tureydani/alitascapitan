import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { errorToResponse, serialize } from "@/lib/api";
import { uploadProductImage, UploadError } from "@/lib/upload";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  try {
    await requireSession(["admin", "empleado"]);
    const { id } = await params;
    const productId = Number(id);

    const existing = await prisma.product.findUnique({ where: { id: productId } });
    if (!existing) {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    }

    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No se envió ningún archivo" }, { status: 400 });
    }

    let imageUrl: string;
    try {
      imageUrl = await uploadProductImage(productId, file);
    } catch (err) {
      if (err instanceof UploadError) {
        return NextResponse.json({ error: err.message }, { status: 400 });
      }
      throw err;
    }

    const product = await prisma.product.update({ where: { id: productId }, data: { imageUrl } });
    return NextResponse.json(serialize(product));
  } catch (err) {
    return errorToResponse(err);
  }
}
