import { NextResponse } from "next/server";
import { db, parseJSON } from "@/lib/db";
import { getIcp } from "@/lib/icp";
import { ensureCompetitorSeed } from "@/lib/competitors";
import { geminiJSON, hasGemini } from "@/lib/gemini";
import { CATEGORY_LABELS } from "@/config/competitors-seed";
import { aiNarrative, buildInput, deterministicNarrative, hashInput, isSectorId, sectorDef, type Narrative, type NarrativeInput, type RawQuote, type RawItem } from "@/lib/market-narrative";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Reads the stored ICP, competitor profiles and whitespace analysis for one sector. Read-only. */
async function gather(sectorId: string): Promise<NarrativeInput | null> {
  const sector = sectorDef(sectorId);
  if (!sector) return null;
  await ensureCompetitorSeed();
  const [icp, rows, ws] = await Promise.all([getIcp(), db.competitor.findMany(), db.marketWhitespace.findUnique({ where: { id: "singleton" } })]);
  return buildInput({
    sector,
    icp,
    categoryLabels: CATEGORY_LABELS,
    competitors: rows.map((c) => ({
      name: c.name, category: c.category, analysisSource: c.analysisSource, pricingModelSummary: c.pricingModelSummary,
      sectorsServed: parseJSON<string[]>(c.sectorsServed, []), reviewQuotes: parseJSON<RawQuote[]>(c.reviewQuotes, []),
    })),
    whitespace: ws && {
      underservedSegments: parseJSON<RawItem[]>(ws.underservedSegments, []), unmetProductGaps: parseJSON<RawItem[]>(ws.unmetProductGaps, []),
      pricingModelGaps: parseJSON<RawItem[]>(ws.pricingModelGaps, []), recommendedGtmWedges: parseJSON<RawItem[]>(ws.recommendedGtmWedges, []),
      summary: ws.summary, source: ws.source,
    },
  });
}

/** The cache table is additive; if it has not been created yet (db push pending) the narrative still works, it just is not cached. */
async function readCache(sector: string) {
  try { return await db.marketNarrative.findUnique({ where: { sector } }); } catch { return null; }
}

function reply(narrative: Narrative, input: NarrativeInput, generatedAt: Date | null, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ narrative, generatedAt, cached: !!generatedAt, stale: !!generatedAt && narrative.inputHash !== hashInput(input), gemini: hasGemini(), ...extra });
}

/** ?sector=legal|tax_accounting|advisory. The cached narrative and its age; with no cache, the plain summary built from stored data (nothing is written). */
export async function GET(req: Request) {
  const sector = new URL(req.url).searchParams.get("sector") ?? "";
  if (!isSectorId(sector)) return NextResponse.json({ error: "sector must be legal, tax_accounting or advisory" }, { status: 400 });
  const input = await gather(sector);
  if (!input) return NextResponse.json({ error: "Unknown sector" }, { status: 400 });
  const row = await readCache(sector);
  const cached = row && parseJSON<Narrative | null>(row.json, null);
  if (row && cached) return reply(cached, input, row.generatedAt);
  return reply(deterministicNarrative(input), input, null);
}

/** Body { sector }. Writes the narrative from the stored data (Gemini when a key is set, else a plain summary) and caches it. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { sector?: string };
  if (!isSectorId(b.sector)) return NextResponse.json({ error: "sector must be legal, tax_accounting or advisory" }, { status: 400 });
  const input = await gather(b.sector);
  if (!input) return NextResponse.json({ error: "Unknown sector" }, { status: 400 });

  const narrative = hasGemini()
    ? (await aiNarrative(input, (a) => geminiJSON({ system: a.system, prompt: a.prompt, schema: a.schema, temperature: 0.2 }))).narrative
    : deterministicNarrative(input, "Gemini is not set up, so this is a plain summary of the stored data.");

  const json = JSON.stringify(narrative);
  try {
    const row = await db.marketNarrative.upsert({ where: { sector: b.sector }, update: { json, generatedAt: new Date() }, create: { sector: b.sector, json } });
    return reply(narrative, input, row.generatedAt);
  } catch {
    return reply(narrative, input, null, { cacheError: "The narrative could not be saved (the market_narratives table may not exist yet)." });
  }
}
