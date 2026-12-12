import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { createCustomerSchema } from "@/lib/validation";
import { errorToResponse, serialize } from "@/lib/api";

export async function GET() {
  try {
    await requireSession(["admin", "empleado"]);
    const customers = await prisma.customer.findMany({ orderBy: { name: "asc" } });
    return NextResponse.json(serialize(customers));
  } catch (err) {
    return errorToResponse(err);
  }
}

export async function POST(req: Request) {
  try {
    await requireSession(["admin", "empleado"]);
    const body = await req.json();
    const data = createCustomerSchema.parse(body);

    const customer = await prisma.customer.create({ data });
    return NextResponse.json(serialize(customer), { status: 201 });
  } catch (err) {
    return errorToResponse(err);
  }
}
