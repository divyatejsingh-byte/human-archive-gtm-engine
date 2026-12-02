import { db, parseJSON } from "./db";
import { analyzeCompany } from "./analyze";
import { getIcp, IcpCriteria, normalizeCriteria } from "./icp";
import { buildSectorIcp, getSectorIcp, nicheByKey } from "./sector-icp";
import { discoverDomains, isValidDomain, randBetween, rootDomain, scrapeDomain, sleep } from "./scraper";
import { hasSerper } from "./serper";
import { runInBackground } from "./background";
import type { Niche } from "../config/industry-map";

// An industry search runs in this Node process; a "running" row that this process did not start is an orphan (server restarted).
const g = globalThis as unknown as { __sectorActive?: string | null };
// On Vercel each request may run on a different instance and jobs can legitimately run up to the function limit, so wait longer.
const ORPHAN_GRACE_MS = process.env.VERCEL ? 6 * 60_000 : 60_000;

const num = (k: string, d: number) => (Number(process.env[k]) > 0 ? Number(process.env[k]) : d);
export const MAX_PER_SEARCH = 40;

/** The three numbers an industry search may override. Only these are stored per industry; everything else follows the live ICP. */
const pickOverrides = (c: IcpCriteria) => ({ min_revenue_usd_m: c.min_revenue_usd_m, min_employees: c.min_employees, country: c.country });

export function discoveryQueries(niche: Niche): string[] {
  const topic = niche.label.replace(/[()]/g, " ").replace(/\s+/g, " ").trim();
  return [
    `${topic} company United States about us`,
    `largest ${topic} companies in the US`,
    `${topic} firm United States "employees" headquarters`,
  ];
}

/** Estimated web searches a run will use: 3 discovery queries plus about 3 per company (news + 2 firmographic lookups). */
export const estimateSearches = (limit: number) => 3 + limit * 3;

async function markOrphans() {
  const running = await db.sectorSearch.findMany({ where: { status: "running" } });
  for (const r of running) {
    if (r.nicheKey !== g.__sectorActive && Date.now() - r.updatedAt.getTime() > ORPHAN_GRACE_MS)
      await db.sectorSearch.update({ where: { id: r.id }, data: { status: "failed", error: "Interrupted (server restarted). Use “Search for more” to continue; companies already searched are not repeated.", currentDomain: null, finishedAt: new Date() } });
  }
}

export async function listSectorSearches() {
  await markOrphans();
  const [rows, counts, good] = await Promise.all([
    db.sectorSearch.findMany({ orderBy: { createdAt: "desc" } }),
    db.company.groupBy({ by: ["sectorKey"], where: { sectorKey: { not: null } }, _count: { _all: true } }),
    db.company.groupBy({ by: ["sectorKey"], where: { sectorKey: { not: null }, shortlistStatus: "shortlisted" }, _count: { _all: true } }),
  ]);
  const total = new Map(counts.map((c) => [c.sectorKey, c._count._all]));
  const ok = new Map(good.map((c) => [c.sectorKey, c._count._all]));
  return rows.map((r) => ({
    nicheKey: r.nicheKey, label: r.label, status: r.status, criteria: normalizeCriteria(parseJSON(r.criteria, {})),
    total: r.total, done: r.done, found: r.found, skippedExisting: r.skippedExisting, failed: r.failed, currentDomain: r.currentDomain,
    creditsUsed: r.creditsUsed, error: r.error, createdAt: r.createdAt, finishedAt: r.finishedAt,
    companyCount: total.get(r.nicheKey) ?? 0, goodFitCount: ok.get(r.nicheKey) ?? 0,
  }));
}

/**
 * Starts an on-demand search for companies in one industry. Nothing runs unless this is called.
 *  - companies already known (in the pipeline, the scan queue, or any earlier industry search) are skipped: no repeat credits
 *  - each new company is scraped once, scored against the industry ICP, and kept for the industry's page
 *  - Hunter is NOT called here; contacts are looked up on demand from the industry page
 */
export async function startSectorSearch(opts: { nicheKey: string; criteria?: Partial<IcpCriteria>; limit?: number }) {
  const niche = nicheByKey(opts.nicheKey);
  if (!niche) throw new Error("Unknown industry");
  if (!hasSerper()) throw new Error("Searching an industry needs SERPER_API_KEY to discover companies. Add it to .env.");
  await markOrphans();
  // Check the database too: on serverless the running search may live on a different instance.
  if (g.__sectorActive || (await db.sectorSearch.findFirst({ where: { status: "running" } }))) throw new Error("Another industry search is already running");

  const base = await getIcp();
  const existing = await db.sectorSearch.findUnique({ where: { nicheKey: niche.key } });
  // The current ICP, with this industry's own overrides (revenue, headcount, country) on top. Lists (exclusions, tools, keywords) always come from the live ICP.
  const criteria = normalizeCriteria({ ...base.criteria, ...(existing ? parseJSON(existing.criteria, {}) : {}), ...(opts.criteria ?? {}) });
  const limit = Math.max(3, Math.min(MAX_PER_SEARCH, Math.round(Number.isFinite(Number(opts.limit)) ? Number(opts.limit) : 15)));
  const data = { label: niche.label, status: "running", criteria: JSON.stringify(pickOverrides(criteria)), total: 0, done: 0, error: null, currentDomain: null, finishedAt: null };
  const search = existing
    ? await db.sectorSearch.update({ where: { id: existing.id }, data })
    : await db.sectorSearch.create({ data: { nicheKey: niche.key, ...data } });

  g.__sectorActive = niche.key;
  runInBackground(() => runSearch(search.id, niche, criteria, limit));
  return search;
}

async function runSearch(searchId: string, niche: Niche, criteria: IcpCriteria, limit: number) {
  const startedAt = new Date();
  const delay: [number, number] = [num("BATCH_DELAY_MIN_MS", 2000), num("BATCH_DELAY_MAX_MS", 5000)];
  try {
    const icp = buildSectorIcp(await getIcp(), niche, criteria);

    // 1. discover candidate domains (a few web searches)
    const found: string[] = [];
    for (const q of discoveryQueries(niche)) {
      for (const d of await discoverDomains(q, limit)) if (!found.includes(d)) found.push(d);
    }

    // 2. dedupe: never look at a company twice
    let skipped = 0;
    const fresh: string[] = [];
    for (const raw of found) {
      const domain = rootDomain(raw);
      if (!isValidDomain(domain)) continue;
      const [company, cand, queued] = await Promise.all([
        db.company.findUnique({ where: { domain }, select: { id: true } }),
        db.sectorCandidate.findUnique({ where: { domain } }),
        db.scrapeQueue.findUnique({ where: { domain } }),
      ]);
      if (company || cand || queued) {
        skipped++;
        if (company && !cand) await db.sectorCandidate.create({ data: { searchId, domain, status: "skipped_existing", companyId: company.id, reason: "already in your pipeline" } });
        continue;
      }
      if (fresh.length >= limit) break;
      fresh.push(domain);
    }
    for (const domain of fresh) await db.sectorCandidate.create({ data: { searchId, domain } });
    await db.sectorSearch.update({ where: { id: searchId }, data: { total: fresh.length, skippedExisting: { increment: skipped } } });

    // 3. scrape + score each new company once (Hunter is left for the industry page)
    let done = 0;
    for (const domain of fresh) {
      let ok = 0, bad = 0;
      await db.sectorSearch.update({ where: { id: searchId }, data: { currentDomain: domain } });
      const cand = await db.sectorCandidate.findUniqueOrThrow({ where: { domain } });
      try {
        const r = await scrapeDomain(domain, { delayMs: delay });
        if (!r.ok || !r.companyId) {
          await db.sectorCandidate.update({ where: { id: cand.id }, data: { status: "failed", reason: "Site unreachable or blocked" } });
          bad++;
        } else {
          await db.company.update({ where: { id: r.companyId }, data: { sectorKey: niche.key, source: "sector_search" } });
          await analyzeCompany(r.companyId, { icp });
          await db.sectorCandidate.update({ where: { id: cand.id }, data: { status: "scraped", companyId: r.companyId } });
          ok++;
        }
      } catch (e) {
        await db.sectorCandidate.update({ where: { id: cand.id }, data: { status: "failed", reason: (e as Error).message.slice(0, 200) } });
        bad++;
      }
      done++;
      await db.sectorSearch.update({ where: { id: searchId }, data: { done, found: { increment: ok }, failed: { increment: bad } } });
      await sleep(randBetween(200, 600));
    }

    const credits = await db.creditLog.aggregate({ _sum: { credits: true }, where: { provider: "serper", createdAt: { gte: startedAt } } });
    await db.sectorSearch.update({
      where: { id: searchId },
      data: { status: "done", currentDomain: null, finishedAt: new Date(), creditsUsed: { increment: credits._sum.credits ?? 0 } },
    });
  } catch (e) {
    await db.sectorSearch.update({ where: { id: searchId }, data: { status: "failed", error: (e as Error).message.slice(0, 300), currentDomain: null, finishedAt: new Date() } }).catch(() => {});
  } finally {
    g.__sectorActive = null;
  }
}

/** Change the ICP of an industry and re-score its companies from their saved pages: no scraping, no new searches. */
export async function updateSectorCriteria(nicheKey: string, criteria: Partial<IcpCriteria>) {
  const row = await db.sectorSearch.findUnique({ where: { nicheKey } });
  if (!row) throw new Error("This industry has not been searched yet");
  const base = await getIcp();
  const merged = normalizeCriteria({ ...base.criteria, ...parseJSON(row.criteria, {}), ...criteria });
  await db.sectorSearch.update({ where: { id: row.id }, data: { criteria: JSON.stringify(pickOverrides(merged)) } });
  const icp = await getSectorIcp(nicheKey);
  const companies = await db.company.findMany({ where: { sectorKey: nicheKey, snapshots: { some: {} } }, select: { id: true, name: true, icpScore: true, shortlistStatus: true } });
  const results: { name: string; before: number | null; after?: number; from: string | null; to?: string; error?: string }[] = [];
  for (const c of companies) {
    try {
      const r = await analyzeCompany(c.id, { icp, reuseFacts: true });
      results.push({ name: c.name, before: c.icpScore, after: r.qualification.icp_score, from: c.shortlistStatus, to: r.qualification.shortlist_status });
    } catch (e) {
      results.push({ name: c.name, before: c.icpScore, from: c.shortlistStatus, error: (e as Error).message });
    }
  }
  return { criteria: merged, rescored: results };
}
