import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/session";
import { errorToResponse, serialize } from "@/lib/api";
import { getSalesReport } from "@/lib/reports";

const querySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

const DAY_MS = 24 * 60 * 60 * 1000;

export async function GET(req: Request) {
  try {
    await requireSession(["admin", "empleado"]);
    const { searchParams } = new URL(req.url);
    const { from, to } = querySchema.parse({
      from: searchParams.get("from") ?? undefined,
      to: searchParams.get("to") ?? undefined,
    });

    const effectiveTo = to ?? new Date();
    const effectiveFrom = from ?? new Date(effectiveTo.getTime() - 6 * DAY_MS);

    const report = await getSalesReport(effectiveFrom, effectiveTo);
    return NextResponse.json(serialize(report));
  } catch (err) {
    return errorToResponse(err);
  }
}
