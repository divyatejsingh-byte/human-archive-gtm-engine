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
  if (email) return "session";
  const secret = process.env.CRON_SECRET;
  if (secret) {
    if (same(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) return "cron";
    if (same(req.headers.get("x-cron-secret") ?? "", secret)) return "cron";
  } else if (process.env.NODE_ENV !== "production") {
    return "cron";
  }
  return null;
}

/** Fire the next chunk without waiting for it to finish (the target answers 202 right away and works in the background). */
export async function chainNext(req: Request, depth: number, maxDepth = 300, path?: string): Promise<boolean> {
  if (depth >= maxDepth) return false;
  const url = new URL(req.url);
  const base = process.env.APP_URL?.replace(/\/$/, "") || url.origin;
  const headers: Record<string, string> = { "x-chain-depth": String(depth + 1) };
  if (process.env.CRON_SECRET) headers["x-cron-secret"] = process.env.CRON_SECRET;
  try {
    const res = await fetch(`${base}${path ?? `${url.pathname}?chunk=1`}`, { method: "POST", headers, signal: AbortSignal.timeout(8000) });
    return res.status < 400;
  } catch (e) {
    console.warn(`[chain] could not start the next chunk: ${(e as Error).message}`);
    return false;
  }
}
