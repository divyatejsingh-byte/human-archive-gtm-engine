import { NextResponse } from "next/server";
import { creditsToday, serperToday } from "@/lib/credits";
import { db, parseJSON } from "@/lib/db";
import { getIcp } from "@/lib/icp";
import { providerStatus } from "@/lib/enrichment-waterfall";
import { PToolLog, partnerRunActive } from "@/lib/partner-discovery";
import { PARTNER_STATUSES, PARTNER_TITLES, PARTNER_TYPE_LABEL, PARTNER_TYPES, QUALIFY_SCORE } from "@/lib/partner-logic";
import { strictMode } from "@/lib/strict";

export const dynamic = "force-dynamic";

/** Channel partners (filter: ?type= &vertical= &status=). status "all" hides rejected ones. Also the live ICP industries and run status. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const type = q.get("type") ?? "all";
  const vertical = q.get("vertical") ?? "all";
  const status = q.get("status") ?? "all";
  const [rows, icp, active, hunter, serper] = await Promise.all([
    db.channelPartner.findMany({
      where: {
        ...(type !== "all" ? { partnerType: type } : {}),
        ...(status === "all" ? { status: { not: "rejected" } } : { status }),
      },
      orderBy: [{ partnerFitScore: "desc" }, { createdAt: "desc" }],
    }),
    getIcp(),
    partnerRunActive(),
    creditsToday(),
    serperToday(),
  ]);
  const list = rows
    .map((p) => ({
      id: p.id, name: p.name, domain: p.domain, city: p.city, state: p.state, country: p.country, partnerType: p.partnerType,
      servedVerticals: parseJSON<string[]>(p.servedVerticals, []), techEcosystems: parseJSON<string[]>(p.techEcosystems, []),
      estimatedHeadcount: p.estimatedHeadcount, partnerFitScore: p.partnerFitScore, fitRationale: p.fitRationale,
      scoreBreakdown: parseJSON<{ id: string; name: string; points: number; max: number; reason: string }[]>(p.scoreBreakdown, []),
      evidenceUrls: parseJSON<string[]>(p.evidenceUrls, []), pocName: p.pocName, pocTitle: p.pocTitle, pocEmail: p.pocEmail, emailStatus: p.emailStatus,
      pocFirstName: p.pocFirstName, pocLastName: p.pocLastName, pocPhone: p.pocPhone, phoneSource: p.phoneSource, enrichmentSource: p.enrichmentSource,
      hunterLookupDone: p.hunterLookupDone, apolloLookupDone: p.apolloLookupDone, draftSubject: p.draftSubject, draftBody: p.draftBody, status: p.status, scanState: p.scanState, lastError: p.lastError,
      foundBy: p.foundBy, approvedAt: p.approvedAt, sentAt: p.sentAt, sendMode: p.sendMode, createdAt: p.createdAt,
    }))
    .filter((p) => vertical === "all" || p.servedVerticals.includes(vertical));
  const counts = await db.channelPartner.groupBy({ by: ["status"], _count: { _all: true } });
  const lastRun = rows.find((r) => r.runId)?.runId ? await db.discoveryRun.findUnique({ where: { id: rows.find((r) => r.runId)!.runId! } }) : null;
  return NextResponse.json({
    partners: list,
    counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])),
    waiting: await db.channelPartner.count({ where: { scanState: "queued", scanAttempts: { lt: 3 } } }),
    scanning: active,
    industries: icp.target_verticals.filter((v) => v.key !== "other").map((v) => ({ key: v.key, label: v.label })),
    types: PARTNER_TYPES.map((t) => ({ key: t, label: PARTNER_TYPE_LABEL[t] })),
    statuses: PARTNER_STATUSES,
    titles: PARTNER_TITLES,
    qualifyScore: QUALIFY_SCORE,
    lastRun: lastRun ? { note: lastRun.note, queued: lastRun.queued, skippedKnown: lastRun.skippedKnown, tools: parseJSON<PToolLog[]>(lastRun.tools, []) } : null,
    sending: { live: !!process.env.RESEND_API_KEY, strict: strictMode() },
    credits: { hunter: hunter.credits, serper: serper.credits },
    // ?check=1 asks Hunter's free account endpoint so the header pill is current
    providers: await providerStatus(q.get("check") === "1"),
  });
}
