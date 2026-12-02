import { createHash, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { COOKIE, verifySession } from "./session";

const same = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

/**
 * Who is calling a cron-style endpoint?
 *  "cron"    : Vercel Cron / an external scheduler (`Authorization: Bearer <CRON_SECRET>`) or a chained chunk (`x-cron-secret: <CRON_SECRET>`).
 *              With no CRON_SECRET, only outside production (local dev), as before.
 *  "session" : a signed-in user (the manual "Step batch" button).
 *  null      : not allowed.
 */
export async function authorizeCron(req: Request): Promise<"cron" | "session" | null> {
  // A signed-in person is always a manual step (never chains), even where cron callers are allowed without a secret (local dev).
  const email = await verifySession((await cookies()).get(COOKIE)?.value);
  // A signed-in person may only trigger paid work with a POST (the buttons do). A GET can be fired by any other website via a link or image,
  // and the session cookie rides along on top-level navigations, so GET stays reserved for the scheduler's secret.
  if (email && req.method !== "GET" && req.method !== "HEAD") return "session";
  const secret = process.env.CRON_SECRET;
  if (secret) {
    if (same(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) return "cron";
    if (same(req.headers.get("x-cron-secret") ?? "", secret)) return "cron";
  } else if (process.env.NODE_ENV !== "production") {
    return "cron";
  }
  return null;
}

/** Chain depth from the request header, kept inside 0..max (a negative or huge value must not defeat the depth limit). */
export function chainDepth(req: Request, max = 300): number {
  const n = Math.trunc(Number(req.headers.get("x-chain-depth") ?? 0));
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), max) : 0;
}

/** Fire the next chunk without waiting for it to finish (the target answers 202 right away and works in the background). */
export async function chainNext(req: Request, depth: number, maxDepth = 300, path?: string): Promise<boolean> {
  if (depth >= maxDepth) return false;
  const url = new URL(req.url);
  // The CRON_SECRET travels in this request, so the target must be configuration we trust, never a host taken from the incoming request
  // (a forged Host header would otherwise receive the secret). APP_URL, then the platform's own deployment host; the request origin only in local dev.
  const configured = process.env.APP_URL?.replace(/\/$/, "") || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "");
  if (!configured && process.env.NODE_ENV === "production") { console.warn("[chain] APP_URL is not set, so the next chunk was not started"); return false; }
  const base = configured || url.origin;
  const headers: Record<string, string> = { "x-chain-depth": String(depth + 1) };
  if (process.env.CRON_SECRET) headers["x-cron-secret"] = process.env.CRON_SECRET;
  try {
    // redirect "manual": the secret must never follow a redirect to another host (and a redirect is not a started chunk).
    const res = await fetch(`${base}${path ?? `${url.pathname}?chunk=1`}`, { method: "POST", headers, signal: AbortSignal.timeout(8000), redirect: "manual" });
    return res.status < 300;
  } catch (e) {
    console.warn(`[chain] could not start the next chunk: ${(e as Error).message}`);
    return false;
  }
}
