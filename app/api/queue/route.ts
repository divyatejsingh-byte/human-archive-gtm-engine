import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readBody, strList } from "@/lib/http";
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
  const { domains } = await readBody(req);
  const list = strList(Array.isArray(domains) ? domains : typeof domains === "string" ? domains.slice(0, 50_000).split(/[\s,;]+/) : [], 500, 253);
  if (!list.length) return NextResponse.json({ error: "domains required (up to 500 at a time)" }, { status: 400 });
  return NextResponse.json(await enqueueDomains(list));
}
