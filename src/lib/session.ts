import { cookies } from "next/headers";
import { SESSION_COOKIE_NAME, SessionPayload, verifySession } from "@/lib/auth";

/** Reads and verifies the session cookie in a Server Component, Route Handler or Server Action. */
export async function getSession(): Promise<SessionPayload | null> {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySession(token);
}

export async function requireSession(
  allowedRoles?: SessionPayload["role"][]
): Promise<SessionPayload> {
  const session = await getSession();
  if (!session) {
    throw new HttpError("No autenticado", 401);
  }
  if (allowedRoles && !allowedRoles.includes(session.role)) {
    throw new HttpError("No autorizado para esta acción", 403);
  }
  return session;
}

/** Error con un status HTTP explícito — no solo de autenticación: cualquier ruta la usa para rechazar una regla de negocio con el código y mensaje exactos. */
export class HttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
