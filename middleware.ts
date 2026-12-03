import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, verifySession } from "@/lib/session";

function isPublic(p: string) {
  return (
    p === "/login" ||
    p.startsWith("/api/auth/") ||
    p === "/api/outreach/followups"
  );
}

/**
 * Auth middleware:
 * - If AUTH_PASSWORD + AUTH_SECRET + AUTH_ALLOWED_EMAILS are configured, enforce session auth.
 * - If auth env vars are NOT set (local Monday Morning Test setup), allow immediate dashboard access.
 */
export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (isPublic(pathname)) return NextResponse.next();

  const authEnabled =
    !!process.env.AUTH_PASSWORD &&
    (process.env.AUTH_SECRET || "").length >= 32 &&
    !!(process.env.AUTH_ALLOWED_EMAILS || "").trim();

  if (!authEnabled) {
    return NextResponse.next();
  }

  const email = await verifySession(req.cookies.get(COOKIE)?.value);
  if (email) {
    const origin = req.headers.get("origin");
    if (origin && req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS") {
      let same = false;
      try {
        same = new URL(origin).host === req.nextUrl.host;
      } catch {
        // malformed origin
      }
      if (!same) return NextResponse.json({ error: "Cross-site request blocked" }, { status: 403 });
    }
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!api/|_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|gif|webp|ico)$).*)", "/api/:path*"],
};
