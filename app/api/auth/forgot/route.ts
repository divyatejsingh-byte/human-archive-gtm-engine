import { NextResponse } from "next/server";
import { authConfigured, clientIp, isAllowed, normEmail } from "@/lib/auth";
import { mailConfigured, sendMail } from "@/lib/mail";
import { runInBackground } from "@/lib/background";
import { limited } from "@/lib/ratelimit";

export const runtime = "nodejs";

const HOUR = 60 * 60 * 1000;

export async function POST(req: Request) {
  if (!authConfigured()) {
    return NextResponse.json({ error: "Login isn't configured on this server." }, { status: 503 });
  }
  const body = await req.json().catch(() => ({}));
  const email = normEmail(body.email);
  if (!email || !email.includes("@")) return NextResponse.json({ error: "Enter your email address." }, { status: 400 });
  if (limited(`forgot-ip:${clientIp(req)}`, 5, HOUR) || limited(`forgot-email:${email}`, 3, HOUR)) {
    return NextResponse.json({ error: "Too many requests. Try again in an hour." }, { status: 429 });
  }

  const known = isAllowed(email);
  const base = (process.env.APP_URL || new URL(req.url).origin).replace(/\/$/, "");
  const message = `Hi,\n\nYou asked for your Sortment Pulse password.\n\nPassword: ${process.env.AUTH_PASSWORD}\n\nSign in at ${base}/login\n\nIf you didn't ask for this, you can ignore this email.`;

  if (!mailConfigured()) {
    // Same answer for known and unknown emails. Nothing is sent, and we say so.
    if (known && process.env.NODE_ENV !== "production") {
      console.log(`\n[forgot-password] Email isn't configured. Would have sent to ${email}:\n${message}\n`);
    }
    return NextResponse.json({
      ok: true,
      configured: false,
      message: "Email sending isn't set up on this server yet, so no email was sent. Ask the admin to add the SMTP settings.",
    });
  }

  // The email is sent after the answer goes out and failures are only logged, so the response (its content, its status AND its timing) is identical
  // for an allowed and a non-allowed address: this endpoint cannot be used to find out who is on the list.
  if (known) {
    runInBackground(async () => {
      try { await sendMail(email, "Your Sortment Pulse password", message); }
      catch (e) { console.error("[forgot-password] send failed:", e instanceof Error ? e.message : e); }
    });
  }
  return NextResponse.json({
    ok: true,
    configured: true,
    message: "If that email is allowed to sign in, the password has been sent to it. Check your inbox (and spam).",
  });
}
