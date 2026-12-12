import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySession } from "@/lib/auth";

// Routes under /admin (except /admin/login) require a valid session.
// Write-and-destructive API routes (products/orders/order_items/payments/users
// mutations) also require a valid session — enforced here for defense in depth,
// and again inside each route handler via requireSession().
const PROTECTED_PAGE_PREFIX = "/admin";
const PUBLIC_ADMIN_PATHS = ["/admin/login"];

export default async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isProtectedPage =
    pathname.startsWith(PROTECTED_PAGE_PREFIX) &&
    !PUBLIC_ADMIN_PATHS.includes(pathname);

  if (!isProtectedPage) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = token ? await verifySession(token) : null;

  if (!session) {
    const loginUrl = new URL("/admin/login", request.url);
    loginUrl.searchParams.set("from", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*"],
};
