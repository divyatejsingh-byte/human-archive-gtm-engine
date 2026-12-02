import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, verifySession } from "@/lib/session";

// Public: login page, auth endpoints, and cron endpoints (which check their own CRON_SECRET bearer token).
function isPublic(p: string) {
  return (
    p === "/login" ||
    p.startsWith("/api/auth/") ||
    p.startsWith("/api/cron/") ||
    p === "/api/competitors/auto-sync" ||
    p === "/api/events/auto-sync" || // own CRON_SECRET / session check
    p === "/api/events/calendar.ics" // own secret-token check (calendar apps cannot sign in)
  );
}

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (isPublic(pathname)) return NextResponse.next();

  const email = await verifySession(req.cookies.get(COOKIE)?.value);
  if (email) {
    // Defence in depth on top of SameSite=Lax: a browser-sent state-changing request must come from this same site.
    const origin = req.headers.get("origin");
    if (origin && req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS") {
      let same = false;
      try { same = new URL(origin).host === req.nextUrl.host; } catch { /* malformed Origin: treated as cross-site */ }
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
  // The static-file exclusion applies to pages only; every /api path always goes through the session check (an /api route named "x.png" must not skip it).
  matcher: ["/((?!api/|_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|gif|webp|ico)$).*)", "/api/:path*"],
};
