import { NextResponse } from "next/server";
import { authConfigured, clientIp, isAllowed, normEmail, passwordOk } from "@/lib/auth";
import { limited } from "@/lib/ratelimit";
import { COOKIE, MAX_AGE, signSession } from "@/lib/session";

export const runtime = "nodejs";

const WIN = 15 * 60 * 1000;

export async function POST(req: Request) {
  if (!authConfigured()) {
    return NextResponse.json({ error: "Login isn't configured on this server (AUTH_* settings are missing)." }, { status: 503 });
  }
  const body = await req.json().catch(() => ({}));
  const email = normEmail(body.email);
  const ip = clientIp(req);
  if (limited(`login-ip:${ip}`, 10, WIN) || (email && limited(`login-email:${email}`, 5, WIN))) {
    return NextResponse.json({ error: "Too many attempts. Please wait 15 minutes and try again." }, { status: 429 });
  }
  // Check both so timing doesn't reveal which part was wrong; same message either way.
  const okPw = passwordOk(body.password);
  const okEmail = isAllowed(email);
  if (!okPw || !okEmail) {
    return NextResponse.json({ error: "Wrong email or password." }, { status: 401 });
  }
  const token = await signSession(email);
  if (!token) return NextResponse.json({ error: "Login isn't configured." }, { status: 503 });
  const res = NextResponse.json({ ok: true, email });
  res.cookies.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
  return res;
}
