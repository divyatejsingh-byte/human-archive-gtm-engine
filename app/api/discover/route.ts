import { NextResponse } from "next/server";
import { discoveryStatus, MAX_FIND, startDiscovery } from "@/lib/discover";
import { queueStatus } from "@/lib/queue";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Latest "find new companies" run with each website's outcome (or ?runId=...), plus today's credit use. */
export async function GET(req: Request) {
  const runId = new URL(req.url).searchParams.get("runId") ?? undefined;
  const [status, q] = await Promise.all([discoveryStatus(runId), queueStatus()]);
  return NextResponse.json({ ...(status ?? { run: null, rows: [], counts: null, active: false }), credits: { hunter: q.hunter, serper: q.serper }, max: MAX_FIND });
}

/**
 * Body: { count?: number } (default and maximum 10).
 * Searches with Hunter Discover, Serper and Gemini, drops every company we already know, and queues the new ones for scanning.
 * Scanning itself happens through /api/cron/daily-batch (a few sites per call), which the Pipeline panel steps through.
 */
export async function POST(req: Request) {
  const { count } = (await req.json().catch(() => ({}))) as { count?: number };
  try {
    return NextResponse.json(await startDiscovery({ count }));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 409 });
  }
}
