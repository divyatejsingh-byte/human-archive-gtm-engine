import { NextResponse } from "next/server";
import { publicError } from "@/lib/http";
import { db } from "@/lib/db";
import { getIcp, IcpCriteria } from "@/lib/icp";
import { estimateSearches, listSectorSearches, MAX_PER_SEARCH, startSectorSearch, updateSectorCriteria } from "@/lib/sector";
import { listCompanies } from "@/lib/serialize";
import { hasSerper } from "@/lib/serper";

export const dynamic = "force-dynamic";

/**
 * GET            -> every industry search (status, counts) + the current ICP's numeric rules (the baseline for new searches)
 * GET ?key=...   -> one industry's page: the search, its scraped companies, and what was skipped
 */
export const maxDuration = 300;

export async function GET(req: Request) {
  const key = new URL(req.url).searchParams.get("key");
  const searches = await listSectorSearches();
  if (!key) {
    const base = await getIcp();
    return NextResponse.json({ searches, baseline: base.criteria, serper: hasSerper(), maxPerSearch: MAX_PER_SEARCH });
  }
  const search = searches.find((s) => s.nicheKey === key);
  if (!search) return NextResponse.json({ error: "This industry has not been searched yet" }, { status: 404 });
  const [companies, cands] = await Promise.all([
    listCompanies({ sectorKey: key }),
    db.sectorCandidate.groupBy({ by: ["status"], where: { search: { nicheKey: key } }, _count: { _all: true } }),
  ]);
  return NextResponse.json({ search, companies, candidates: Object.fromEntries(cands.map((c) => [c.status, c._count._all])) });
}

/** Body: { nicheKey, criteria?, limit?, more? }. A finished search is never re-run unless `more` is true (and even then known companies are skipped). */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { nicheKey?: string; criteria?: Record<string, unknown>; limit?: number; more?: boolean };
  if (!b.nicheKey) return NextResponse.json({ error: "nicheKey required" }, { status: 400 });
  const existing = await db.sectorSearch.findUnique({ where: { nicheKey: b.nicheKey } });
  if (existing && existing.status !== "failed" && !b.more)
    return NextResponse.json({ exists: true, error: "This industry was already searched. Open its page, or use “Search for more”." }, { status: 409 });
  try {
    const s = await startSectorSearch({ nicheKey: b.nicheKey, criteria: b.criteria as Partial<IcpCriteria> | undefined, limit: b.limit });
    return NextResponse.json({ started: true, nicheKey: s.nicheKey, estimatedSearches: estimateSearches(b.limit ?? 15) });
  } catch (e) {
    const msg = (e as Error).message;
    return NextResponse.json({ error: publicError(e) }, { status: msg.includes("already running") ? 409 : 400 });
  }
}

/** Body: { nicheKey, criteria }. Saves the ICP rules for this industry and re-scores its companies from saved pages (no scraping, no credits). */
export async function PATCH(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { nicheKey?: string; criteria?: Record<string, unknown> };
  if (!b.nicheKey || !b.criteria) return NextResponse.json({ error: "nicheKey and criteria required" }, { status: 400 });
  try {
    return NextResponse.json(await updateSectorCriteria(b.nicheKey, b.criteria as Partial<IcpCriteria>));
  } catch (e) {
    return NextResponse.json({ error: publicError(e) }, { status: 400 });
  }
}
