import { NextResponse } from "next/server";
import { publicError } from "@/lib/http";
import { db } from "@/lib/db";
import { autoSyncIfDue, ensureCompetitorSeed, startRun } from "@/lib/competitors";

export const dynamic = "force-dynamic";

/**
 * Body: { ids?: string[]; all?: boolean; due?: boolean; auto?: boolean }
 *  all  -> "Run Full Top 10 Analysis": every tracked competitor, one at a time with 2-5 s randomized delays,
 *          then the whitespace synthesis.
 *  ids  -> re-scrape just those competitors.
 *  due  -> "Sync Due Now": competitors past the 5-day window (works even if Auto-Sync is off).
 *  due+auto -> the tab's on-load stale check: same, but only if Auto-Sync is on.
 * Returns immediately; poll GET /api/competitors for progress.
 */
export const maxDuration = 300;

export async function POST(req: Request) {
  const { ids, all, due, auto } = (await req.json().catch(() => ({}))) as { ids?: string[]; all?: boolean; due?: boolean; auto?: boolean };
  await ensureCompetitorSeed();
  try {
    if (due) {
      const r = await autoSyncIfDue({ force: !auto });
      return NextResponse.json(r, { status: 200 });
    }
    const targets = all ? (await db.competitor.findMany({ select: { id: true }, orderBy: { createdAt: "asc" } })).map((c) => c.id) : ids ?? [];
    const run = await startRun(targets, { synthesize: !!all });
    return NextResponse.json({ runId: run.id, total: run.total });
  } catch (e) {
    const msg = (e as Error).message;
    return NextResponse.json({ error: publicError(e) }, { status: msg.includes("in progress") ? 409 : 400 });
  }
}
