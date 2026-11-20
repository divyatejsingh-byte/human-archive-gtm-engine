import { NextResponse } from "next/server";
import { autoSyncIfDue } from "@/lib/competitors";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * Cron-friendly 5-day sync. Point Vercel Cron / an external scheduler at this (GET or POST), e.g. daily.
 * Finds competitors never analyzed or last analyzed >= 5 days ago, refreshes them sequentially (2-5 s delays),
 * appends newly found review snippets without deleting verified ones, re-synthesizes market whitespace if anything
 * changed, and sets next_sync_at = now + 5 days. Time-boxed (~240 s) and resumable: competitors it didn't reach stay due.
 * Respects the Auto-Sync toggle. Auth: if CRON_SECRET is set, send `Authorization: Bearer <secret>`; required in production.
 */
async function handle(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret ? req.headers.get("authorization") !== `Bearer ${secret}` : process.env.NODE_ENV === "production")
    return NextResponse.json({ error: "Unauthorized (set CRON_SECRET and send it as a Bearer token)" }, { status: 401 });
  try {
    return NextResponse.json(await autoSyncIfDue({ inline: true }));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
export const GET = handle;
export const POST = handle;
