import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession, canUseAdmin } from "@/lib/session";

/**
 * Gate /m (worker PWA) and /admin (console) on a valid session cookie.
 * Runs on the Edge runtime, so it only verifies the JWT — no DB access.
 */
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);

  if (!session) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  if (pathname.startsWith("/admin") && !canUseAdmin(session.role)) {
    const url = req.nextUrl.clone();
    url.pathname = "/m";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/m/:path*", "/admin/:path*"],
};
