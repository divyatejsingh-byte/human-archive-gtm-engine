import { NextResponse } from "next/server";
import { publicError } from "@/lib/http";
import { db, parseJSON } from "@/lib/db";
import { addCompetitor, currentRun, ensureCompetitorSeed, getSettings, isDue, nextSyncOf, startRun, SYNC_DAYS } from "@/lib/competitors";
import { CATEGORY_LABELS } from "@/config/competitors-seed";
import { hasGemini } from "@/lib/gemini";

export const dynamic = "force-dynamic";

/** All competitors + the market whitespace synthesis + the latest run. Seeds the Top 10 starter profiles on first call. */
export const maxDuration = 300;

export async function GET() {
  await ensureCompetitorSeed();
  const settings = await getSettings();
  const [rows, ws, run] = await Promise.all([
    db.competitor.findMany({ include: { snapshots: { select: { id: true, url: true, kind: true, themes: true, scrapedAt: true } } }, orderBy: [{ whitespaceScore: "desc" }, { name: "asc" }] }),
    db.marketWhitespace.findUnique({ where: { id: "singleton" } }),
    currentRun(),
  ]);
  return NextResponse.json({
    categories: CATEGORY_LABELS,
    gemini: hasGemini(),
    competitors: rows.map((c) => ({
      id: c.id, name: c.name, domain: c.domain, category: c.category, isSeed: c.isSeed, seedNotes: c.seedNotes,
      targetIcpSummary: c.targetIcpSummary, pricingModelSummary: c.pricingModelSummary,
      caseStudies: parseJSON(c.scrapedCaseStudies, []), strongPoints: parseJSON<string[]>(c.strongPoints, []), weakPoints: parseJSON<string[]>(c.weakPoints, []),
      reviewQuotes: parseJSON(c.reviewQuotes, []), sortmentWedge: c.sortmentWedge, whitespaceScore: c.whitespaceScore, whitespaceRationale: c.whitespaceRationale,
      analysisSource: c.analysisSource, status: c.status, lastError: c.lastError, pagesCount: c.pagesCount, reviewCount: c.reviewCount, lastAnalyzedAt: c.lastAnalyzedAt,
      sectorsServed: parseJSON<string[]>(c.sectorsServed, []), nextSyncAt: nextSyncOf(c), due: isDue(c),
      sources: c.snapshots.map((s) => ({ ...s, themes: parseJSON<string[]>(s.themes, []) })),
    })),
    whitespace: ws && {
      underservedSegments: parseJSON(ws.underservedSegments, []), unmetProductGaps: parseJSON(ws.unmetProductGaps, []),
      pricingModelGaps: parseJSON(ws.pricingModelGaps, []), recommendedGtmWedges: parseJSON(ws.recommendedGtmWedges, []),
      summary: ws.summary, source: ws.source, synthesizedAt: ws.synthesizedAt,
    },
    run: run && { ...run, errors: parseJSON<string[]>(run.errors, []) },
    sync: (() => {
      const due = rows.filter((c) => isDue(c));
      const upcoming = rows.filter((c) => !isDue(c)).map((c) => nextSyncOf(c)).filter((d): d is Date => !!d).sort((a, b) => a.getTime() - b.getTime());
      return {
        autoSyncEnabled: settings.autoSyncEnabled,
        lastFullSyncAt: settings.lastFullSyncAt,
        intervalDays: SYNC_DAYS,
        dueCount: due.length,
        nextSyncAt: due.length ? null : upcoming[0] ?? null, // null with dueCount > 0 means "due now"
      };
    })(),
  });
}

/** Body: { name, domain, category, notes?, analyze?: boolean } — add a custom competitor (optionally scrape it right away). */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { name?: string; domain?: string; category?: string; notes?: string; analyze?: boolean };
  try {
    const c = await addCompetitor({ name: b.name ?? "", domain: b.domain ?? "", category: b.category ?? "", notes: b.notes });
    if (b.analyze) await startRun([c.id], { synthesize: false });
    return NextResponse.json({ id: c.id, domain: c.domain, analyzing: !!b.analyze });
  } catch (e) {
    return NextResponse.json({ error: publicError(e) }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  await db.competitor.delete({ where: { id } }).catch(() => null);
  return NextResponse.json({ ok: true });
}
