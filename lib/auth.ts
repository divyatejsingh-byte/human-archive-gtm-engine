import { timingSafeEqual, createHash } from "crypto";

export function allowedEmails(): string[] {
  return (process.env.AUTH_ALLOWED_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function authConfigured(): boolean {
  return !!process.env.AUTH_PASSWORD && allowedEmails().length > 0 && (process.env.AUTH_SECRET || "").length >= 32;
}

export function normEmail(e: unknown): string {
  return typeof e === "string" ? e.trim().toLowerCase() : "";
}

export function isAllowed(email: string): boolean {
  return !!email && allowedEmails().includes(email);
}

export function passwordOk(given: unknown): boolean {
  const real = process.env.AUTH_PASSWORD;
  if (!real || typeof given !== "string") return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(real).digest();
  return timingSafeEqual(a, b);
}

export function clientIp(req: Request): string {
  const h = req.headers;
  // On Vercel the platform sets these itself (a client cannot forge x-vercel-forwarded-for); only then is the first x-forwarded-for entry the caller.
  return h.get("x-vercel-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || (h.get("x-forwarded-for") || "").split(",")[0].trim() || "local";
}
