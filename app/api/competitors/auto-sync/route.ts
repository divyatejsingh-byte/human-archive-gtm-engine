import { NextResponse } from "next/server";
import { publicError } from "@/lib/http";
import { after } from "next/server";
import { autoSyncIfDue } from "@/lib/competitors";
import { authorizeCron, chainNext, chainDepth } from "@/lib/cronauth";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

const CHUNK_COMPETITORS = () => (Number(process.env.COMPETITOR_CHUNK_ITEMS) > 0 ? Number(process.env.COMPETITOR_CHUNK_ITEMS) : 1);
const CHUNK_BUDGET_MS = () => (Number(process.env.COMPETITOR_CHUNK_BUDGET_MS) > 0 ? Number(process.env.COMPETITOR_CHUNK_BUDGET_MS) : 50_000);

/**
 * Cron-friendly 5-day sync, in two modes:
 *
 *  CHUNK (default on Vercel, or ?chunk=1): refreshes only COMPETITOR_CHUNK_ITEMS (default 1) due competitor per call, so each call
 *    stays short. A cron/chained call answers 202 at once, works in the background and, if more competitors are still due,
 *    triggers the next chunk itself. The cross-competitor whitespace synthesis runs once, after the last one.
 *    A signed-in user with ?wait=1 advances exactly one step and gets the result.
 *
 *  FULL (?full=1, or local): all due competitors in one time-boxed (~240 s) run, as before.
 *
 * Respects the Auto-Sync toggle. Auth: `Authorization: Bearer <CRON_SECRET>`, `x-cron-secret`, or a signed-in session.
 */
async function handle(req: Request) {
  const who = await authorizeCron(req);
  if (!who) return NextResponse.json({ error: "Unauthorized (sign in, or send CRON_SECRET as a Bearer token)" }, { status: 401 });

  const q = new URL(req.url).searchParams;
  const chunk = q.get("chunk") === "1" || (!!process.env.VERCEL && q.get("full") !== "1");
  try {
    if (!chunk) return NextResponse.json(await autoSyncIfDue({ inline: true }));

    const depth = chainDepth(req);
    const work = async () => {
      // A signed-in person pressing the step button works even when Auto-Sync is off (like "Sync Due Now").
      const r = await autoSyncIfDue({ inline: true, force: who === "session", maxCompetitors: CHUNK_COMPETITORS(), budgetMs: CHUNK_BUDGET_MS() });
      const more = "remaining" in r && typeof r.remaining === "number" && r.remaining > 0;
      const chained = who === "cron" && more ? await chainNext(req, depth, 40) : false;
      // Once the competitors are caught up, the same daily cron also wakes the weekly Events Calendar sync (Hobby allows only 2 cron jobs).
      if (who === "cron" && !more) await chainNext(req, 0, 20, "/api/events/auto-sync?chunk=1");
      return { ...r, chained };
    };
    if (q.get("wait") === "1") return NextResponse.json({ ...(await work()), mode: "chunk" });
    after(() => work().catch((e) => console.error("[auto-sync chunk] failed:", (e as Error).message)));
    return NextResponse.json({ accepted: true, mode: "chunk", chainDepth: depth }, { status: 202 });
  } catch (e) {
    return NextResponse.json({ error: publicError(e) }, { status: 500 });
  }
}
export const GET = handle;
export const POST = handle;
