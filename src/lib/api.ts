import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { HttpError } from "@/lib/session";
import { Prisma } from "@/generated/prisma/client";

/** Wraps a route handler, converting thrown errors into consistent JSON responses. */
export function withErrorHandling(
  handler: (req: Request, ctx: unknown) => Promise<Response>
) {
  return async (req: Request, ctx: unknown) => {
    try {
      return await handler(req, ctx);
    } catch (err) {
      return errorToResponse(err);
    }
  };
}

/**
 * Postgres triggers/CHECK constraints reject writes with a custom message
 * (RAISE EXCEPTION 'texto', or a CHECK violation whose constraint name we
 * don't special-case). Prisma surfaces these as PrismaClientUnknownRequestError
 * with the original Postgres error embedded in `.message` as Rust Debug output,
 * e.g.: `PostgresError { code: "P0001", message: "Producto no disponible", ... }`.
 * This extracts that human message so routes can return a clean 400 instead
 * of a generic 500.
 */
function extractTriggerMessage(err: unknown): string | null {
  if (!(err instanceof Prisma.PrismaClientUnknownRequestError)) {
    return null;
  }
  const match = /message:\s*"((?:[^"\\]|\\.)*)",\s*severity:\s*"ERROR"/.exec(
    err.message
  );
  if (!match) return null;
  return match[1].replace(/\\"/g, '"').replace(/\\n/g, "\n");
}

export function errorToResponse(err: unknown): NextResponse {
  if (err instanceof HttpError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      { error: "Datos inválidos", details: err.issues },
      { status: 400 }
    );
  }
  const triggerMessage = extractTriggerMessage(err);
  if (triggerMessage) {
    if (triggerMessage.includes("products_stock_check")) {
      return NextResponse.json(
        { error: "Stock insuficiente para completar esta operación" },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: triggerMessage }, { status: 400 });
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      const target = (err.meta?.target as string | string[] | undefined) ?? "";
      const targetStr = Array.isArray(target) ? target.join(",") : target;
      const modelName = err.meta?.modelName as string | undefined;
      if (modelName === "CashSession") {
        return NextResponse.json(
          { error: "Ya hay una jornada de caja abierta" },
          { status: 409 }
        );
      }
      if (targetStr.includes("request_key")) {
        return NextResponse.json(
          { error: "Este cobro ya se registró" },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { error: "Ya existe un registro con ese valor único" },
        { status: 409 }
      );
    }
    if (err.code === "P2025") {
      return NextResponse.json(
        { error: "Registro no encontrado" },
        { status: 404 }
      );
    }
    if (err.code === "P2003") {
      return NextResponse.json(
        { error: "Referencia inválida (clave foránea)" },
        { status: 400 }
      );
    }
  }
  console.error(err);
  return NextResponse.json(
    {
      error: "Error interno del servidor",
      debug: err instanceof Error ? { name: err.name, message: err.message } : String(err),
    },
    { status: 500 }
  );
}

/**
 * Recursively converts Prisma Decimal fields to plain numbers for JSON responses.
 *
 * Can't do this via a JSON.stringify replacer: Decimal has its own toJSON()
 * (returning a string), which JSON.stringify calls before the replacer ever
 * sees the value — so the replacer only ever observes a string, never the
 * Decimal instance. Walking the object tree ourselves sees the real value.
 */
export function serialize<T>(value: T): T {
  if (Prisma.Decimal.isDecimal(value)) {
    return value.toNumber() as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => serialize(item)) as T;
  }
  if (value instanceof Date) {
    return value as T;
  }
  if (value !== null && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value)) {
      result[key] = serialize(val);
    }
    return result as T;
  }
  return value;
}
