import { NextResponse } from "next/server";
import { runBatch } from "@/lib/queue";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * Daily batch worker. Schedule it (e.g. every 10 minutes via Vercel Cron / cron-job.org / system cron).
 * Each call is time-boxed (BATCH_BUDGET_MS, default 200s) so it never times out, and resumable:
 * it claims up to the remaining daily cap (default 100 domains/day) from the queue and processes 3 at a time.
 * Auth: if CRON_SECRET is set, requests need `Authorization: Bearer <CRON_SECRET>`. In production it is required.
 */
async function handle(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret ? req.headers.get("authorization") !== `Bearer ${secret}` : process.env.NODE_ENV === "production")
    return NextResponse.json({ error: "Unauthorized (set CRON_SECRET and send it as a Bearer token)" }, { status: 401 });
  try {
    return NextResponse.json(await runBatch());
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
export const GET = handle;
export const POST = handle;
