import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { enqueueDomains, queueStatus } from "@/lib/queue";

export const dynamic = "force-dynamic";

/** Queue + today's batch + Hunter credit counter (powers the dashboard header). */
export async function GET(req: Request) {
  const status = await queueStatus();
  const items = new URL(req.url).searchParams.get("items")
    ? await db.scrapeQueue.findMany({ orderBy: { updatedAt: "desc" }, take: 100 })
    : undefined;
  return NextResponse.json({ ...status, items });
}

/** Body: { domains: string[] | string } — newline/comma separated string is accepted. Deduped. */
export async function POST(req: Request) {
  const { domains } = (await req.json().catch(() => ({}))) as { domains?: string[] | string };
  const list = Array.isArray(domains) ? domains : String(domains ?? "").split(/[\s,;]+/);
  if (!list.filter(Boolean).length) return NextResponse.json({ error: "domains required" }, { status: 400 });
  return NextResponse.json(await enqueueDomains(list));
}
