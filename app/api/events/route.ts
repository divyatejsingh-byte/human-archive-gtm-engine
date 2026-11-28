import { NextResponse } from "next/server";
import { db, parseJSON } from "@/lib/db";
import { dueIndustries, EVENT_STATUSES, EVENT_TYPES, eventSyncInfo } from "@/lib/event-miner";
import { getIcp } from "@/lib/icp";
import { icsToken } from "@/lib/ics";

export const dynamic = "force-dynamic";

/** Events (filter with ?vertical= &type= &status=). status "all" hides dismissed ones. Also returns the live ICP industries and the calendar link. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const vertical = q.get("vertical");
  const type = q.get("type");
  const status = q.get("status") ?? "all";
  const [rows, icp, info, due] = await Promise.all([
    db.industryEvent.findMany({
      where: {
        ...(vertical && vertical !== "all" ? { vertical } : {}),
        ...(type && type !== "all" ? { eventType: type } : {}),
        ...(status === "all" ? { status: { not: "dismissed" } } : { status }),
      },
      orderBy: { startDate: "asc" },
    }),
    getIcp(),
    eventSyncInfo(),
    dueIndustries(new Date(Date.now() - 7 * 86_400_000)),
  ]);
  const counts = await db.industryEvent.groupBy({ by: ["status"], _count: { _all: true } });
  // Where the pipeline sits (Company has no state column, so geography is country-level: US vs elsewhere). hotStates stays empty until one exists.
  const [pipelineTotal, pipelineUs] = await Promise.all([db.company.count({ where: { rejected: false } }), db.company.count({ where: { rejected: false, hqCountry: "US" } })]);
  const base = process.env.APP_URL?.replace(/\/$/, "") || new URL(req.url).origin;
  const token = icsToken();
  return NextResponse.json({
    events: rows.map((e) => ({
      id: e.id, title: e.title, vertical: e.vertical, eventType: e.eventType, startDate: e.startDate, endDate: e.endDate, city: e.city, state: e.state,
      isVirtual: e.isVirtual, organizer: e.organizer, registrationUrl: e.registrationUrl, sourceUrl: e.sourceUrl, icpFitScore: e.icpFitScore,
      targetPersonas: e.targetPersonas, recommendedPlay: e.recommendedPlay, competitorsPresent: parseJSON<string[]>(e.competitorsPresent, []),
      status: e.status, lastSyncedAt: e.lastSyncedAt,
    })),
    now: new Date().toISOString(),
    pipeline: { total: pipelineTotal, us: pipelineUs, hotStates: [] as string[] },
    counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])),
    industries: icp.target_verticals.filter((v) => v.key !== "other").map((v) => ({ key: v.key, label: v.label })),
    types: EVENT_TYPES,
    lastSyncedAt: info.lastSyncedAt,
    syncNotes: info.notes,
    dueIndustries: due.length,
    icsUrl: token ? `${base}/api/events/calendar.ics?token=${token}` : null,
  });
}

/** Body: { id, status }: shortlist, mark attending, dismiss (or put back to discovered). */
export async function PATCH(req: Request) {
  const { id, status } = (await req.json().catch(() => ({}))) as { id?: string; status?: string };
  if (!id || !status || !(EVENT_STATUSES as readonly string[]).includes(status)) return NextResponse.json({ error: "id and a valid status are required" }, { status: 400 });
  try {
    const e = await db.industryEvent.update({ where: { id }, data: { status } });
    return NextResponse.json({ id: e.id, status: e.status });
  } catch {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }
}
