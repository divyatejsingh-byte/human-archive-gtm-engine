import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { enqueueDomains } from "@/lib/queue";

export const dynamic = "force-dynamic";

/**
 * Body: { eventId, domains: string | string[] } (newline, comma or space separated).
 * Queues the companies attending or exhibiting at the event for the normal scan (score, then contacts only for good fits, then a draft).
 * Each one carries "Attending/Exhibiting at {Event} ({City}, {State})" as the drafter's primary hook.
 * A company we already know is never scanned again: the event note is just added to it.
 */
export async function POST(req: Request) {
  const { eventId, domains } = (await req.json().catch(() => ({}))) as { eventId?: string; domains?: string | string[] };
  const list = (Array.isArray(domains) ? domains : String(domains ?? "").split(/[\s,;]+/)).filter(Boolean);
  if (!eventId || !list.length) return NextResponse.json({ error: "eventId and at least one domain are required" }, { status: 400 });
  const e = await db.industryEvent.findUnique({ where: { id: eventId } });
  if (!e) return NextResponse.json({ error: "Event not found" }, { status: 404 });
  const where = e.isVirtual ? "Virtual" : [e.city, e.state].filter(Boolean).join(", ");
  const hook = `Attending/Exhibiting at ${e.title}${where ? ` (${where})` : ""}`;
  const r = await enqueueDomains(list, { hook });
  return NextResponse.json({ ...r, hook });
}
