import { NextResponse } from "next/server";
import { publicError } from "@/lib/http";
import { after } from "next/server";
import { authorizeCron, chainNext, chainDepth } from "@/lib/cronauth";
import { syncEvents } from "@/lib/event-miner";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

const WEEK = 7 * 86_400_000;

/**
 * Events Calendar sync, one ICP industry per call so a call always finishes quickly.
 *
 *  CHUNK (default on Vercel, or ?chunk=1): searches ONE industry that has not been searched in the last 7 days. A cron/chained call
 *    answers 202 at once, works in the background and, while industries are still due, triggers the next call itself.
 *    A signed-in person with ?wait=1&since=<ISO time> (the "Sync Events Now" button) does one industry and gets the result; `since`
 *    makes every industry not searched since that moment due, so repeated presses walk through all of them.
 *  FULL (?full=1, or local): every due industry in one call.
 *
 * The weekly trigger piggybacks on the daily competitor sync cron (Vercel Hobby allows only 2 cron jobs), and each industry is only
 * searched when it is more than 7 days old. Auth: Bearer CRON_SECRET, x-cron-secret, or a signed-in session.
 */
async function handle(req: Request) {
  const who = await authorizeCron(req);
  if (!who) return NextResponse.json({ error: "Unauthorized (sign in, or send CRON_SECRET as a Bearer token)" }, { status: 401 });

  const q = new URL(req.url).searchParams;
  const chunk = q.get("chunk") === "1" || (!!process.env.VERCEL && q.get("full") !== "1");
  const sinceRaw = q.get("since");
  const parsed = sinceRaw ? new Date(sinceRaw) : null;
  const since = parsed && !isNaN(parsed.getTime()) ? parsed : new Date(Date.now() - WEEK);
  try {
    const depth = chainDepth(req);
    const work = async () => {
      const r = await syncEvents({ since, maxIndustries: chunk ? 1 : undefined });
      const chained = who === "cron" && chunk && r.remaining > 0 ? await chainNext(req, depth, 20, "/api/events/auto-sync?chunk=1") : false;
      return { ...r, chained };
    };
    if (!chunk || q.get("wait") === "1") return NextResponse.json({ ...(await work()), mode: chunk ? "chunk" : "full" });
    after(() => work().catch((e) => console.error("[events auto-sync] failed:", (e as Error).message)));
    return NextResponse.json({ accepted: true, mode: "chunk", chainDepth: depth }, { status: 202 });
  } catch (e) {
    return NextResponse.json({ error: publicError(e) }, { status: 500 });
  }
}
export const GET = handle;
export const POST = handle;
