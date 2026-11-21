import { db, parseJSON } from "./db";
import { geminiGrounded, hasGemini } from "./gemini";
import { hunterMode } from "./hunter";
import { getIcp, IcpCriteria } from "./icp";
import { domainStem } from "./brand";
import { exclusionReason } from "./exclusions";
import { isCandidateDomain, rootDomain } from "./scraper";
import { hasSerper, serperSearch } from "./serper";

/**
 * "Find new companies": looks for companies that fit the ICP using several tools, in this order, and hands the NEW ones to the scanner.
 *   1. Hunter Discover  (free; filtered by country, size and industry keywords; known domains are excluded at the source)
 *   2. Serper / Google web search  (1 credit per search)
 *   3. Gemini with Google Search grounding
 * The scanner then reads each company's own website directly (home, about, locations, careers, news), so a company is still scored
 * from its own pages even when no search tool returns any data about it.
 *
 * Nothing is ever paid for twice:
 *   - a domain that is already a company, in the scan queue, or in an industry search is dropped before any scan or credit
 *   - each (tool, industry, place) search runs once, ever (discovery_queries), so the next click goes to new ground
 *   - the scanner itself skips scraped domains, and Hunter contact lookups are once per domain (hunterEnrichedAt)
 */

export const MAX_FIND = 10;
const MAX_SERPER_SEARCHES = () => (Number(process.env.DISCOVER_MAX_SEARCHES) > 0 ? Number(process.env.DISCOVER_MAX_SEARCHES) : 4);
const MAX_HUNTER_CALLS = 4;
const MAX_GEMINI_CALLS = 2;

const US_PLACES = [
  "New York", "California", "Texas", "Florida", "Illinois", "Pennsylvania", "Ohio", "Georgia", "North Carolina", "Massachusetts",
  "New Jersey", "Virginia", "Washington", "Arizona", "Minnesota", "Colorado", "Michigan", "Tennessee", "Missouri", "Maryland",
];

export interface ToolLog { tool: "hunter_discover" | "serper" | "gemini_search"; tried: number; found: number; queued: number; note?: string }
export interface DiscoverResult { runId: string; wanted: number; queued: number; skippedKnown: number; tools: ToolLog[]; note: string }

interface Cand { domain: string; name?: string; tool: ToolLog["tool"] }

const HUNTER_BUCKETS: [number, number, string][] = [
  [1, 10, "1-10"], [11, 50, "11-50"], [51, 200, "51-200"], [201, 500, "201-500"], [501, 1000, "501-1000"], [1001, 5000, "1001-5000"], [5001, 10000, "5001-10000"], [10001, Infinity, "10001+"],
];
/** Every Hunter headcount bucket that overlaps the ICP's headcount range (a maximum of 0 means no upper limit). */
const bucketsBetween = (min: number, max: number) => HUNTER_BUCKETS.filter(([lo, hi]) => hi >= min && (max <= 0 || lo <= max)).map(([, , label]) => label);

const geoName = (g: string) => (g === "US" ? "United States" : g);
const countryName = (c: IcpCriteria) => c.target_geographies.map(geoName).join(" or ");
const ISO: Record<string, string> = { us: "US", "united states": "US", canada: "CA", "united kingdom": "GB", uk: "GB", "great britain": "GB", australia: "AU", ireland: "IE", india: "IN", germany: "DE", france: "FR", singapore: "SG", netherlands: "NL" };
/** Hunter wants ISO country codes; names it cannot map are dropped (Hunter then searches the rest). */
const isoCountries = (c: IcpCriteria) => [...new Set(c.target_geographies.map((g) => (/^[A-Za-z]{2}$/.test(g) ? g.toUpperCase() : ISO[g.toLowerCase()])).filter(Boolean))];
const keywordText = (c: IcpCriteria) => c.discovery_keywords.slice(0, 4).join(" OR ");

async function knownSet(domains: string[]): Promise<Set<string>> {
  if (!domains.length) return new Set();
  const [a, b, c] = await Promise.all([
    db.company.findMany({ where: { domain: { in: domains } }, select: { domain: true } }),
    db.scrapeQueue.findMany({ where: { domain: { in: domains } }, select: { domain: true } }),
    db.sectorCandidate.findMany({ where: { domain: { in: domains } }, select: { domain: true } }),
  ]);
  return new Set([...a, ...b, ...c].map((x) => x.domain));
}

/** Up to 100 most recently seen domains, sent to Hunter's exclude filter so it never returns them again. */
async function recentKnown(): Promise<string[]> {
  const [a, b, c] = await Promise.all([
    db.company.findMany({ select: { domain: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 100 }),
    db.scrapeQueue.findMany({ select: { domain: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 100 }),
    db.sectorCandidate.findMany({ select: { domain: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 100 }),
  ]);
  return [...new Set([...a, ...b, ...c].sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime()).map((x) => x.domain))].slice(0, 100);
}

/** A US ICP skips other countries' sites (kpmg.ca, bdo.co.uk): they would only be scanned to be rejected. */
const OK_FOREIGN_LOOKING_TLDS = new Set(["us", "co", "io", "ai", "me", "tv"]);
function fitsCountry(domain: string, criteria: IcpCriteria): boolean {
  if (!criteria.target_geographies.every((g) => g === "US")) return true;
  const tld = domain.split(".").pop() ?? "";
  return tld.length !== 2 || OK_FOREIGN_LOOKING_TLDS.has(tld);
}

/** Brand stems of everything we already have (kpmg.com known means kpmg.ca is the same company, so skip it too). */
async function knownStems(): Promise<Set<string>> {
  const [a, b, c] = await Promise.all([
    db.company.findMany({ select: { domain: true } }),
    db.scrapeQueue.findMany({ select: { domain: true } }),
    db.sectorCandidate.findMany({ select: { domain: true } }),
  ]);
  return new Set([...a, ...b, ...c].map((x) => domainStem(x.domain)));
}

async function claimSearch(key: string): Promise<boolean> {
  try { await db.discoveryQuery.create({ data: { key } }); return true; } catch { return false; } // unique key: already run before
}
async function searchUsed(key: string) { return !!(await db.discoveryQuery.findUnique({ where: { key } })); }

/** Next unused place for a (tool, industry): the first search of each place is the only one we ever run. */
async function nextPlace(tool: string, vertical: string, criteria: IcpCriteria): Promise<string | null> {
  const places = criteria.target_geographies.includes("US") ? US_PLACES : criteria.target_geographies.map(geoName);
  for (const p of places) if (!(await searchUsed(`${tool}|${vertical}|${p}`))) return p;
  return null;
}

/* ---------------- tool 1: Hunter Discover (free) ---------------- */
async function viaHunter(verticals: { key: string; label: string }[], criteria: IcpCriteria, need: number, log: ToolLog): Promise<Cand[]> {
  if (hunterMode() !== "live") { log.note = "Skipped: no live Hunter key"; return []; }
  const out: Cand[] = [];
  const exclude = await recentKnown();
  // Round-robin the industries, one call each, so one industry can't crowd out the others.
  for (let i = 0; i < MAX_HUNTER_CALLS && out.length < need * 2; i++) {
    const v = verticals[i % verticals.length];
    // Hunter's free plan cannot page, so the exclude list (every known domain) is what moves each new click on.
    const body = {
      query: `${v.label} companies in ${countryName(criteria)}`,
      headquarters_location: isoCountries(criteria).length ? { include: isoCountries(criteria).map((country) => ({ country })) } : undefined,
      headcount: bucketsBetween(criteria.min_employees, criteria.max_employees),
      keywords: criteria.discovery_keywords.length ? { include: criteria.discovery_keywords.slice(0, 10), match: "any" } : undefined,
      company_type: { exclude: ["government agency", "non profit", "educational", "educational institution", "self employed", "sole proprietorship"] },
      // Your excluded domains first, then the most recently seen companies; Hunter allows 100 in total.
      organization: { exclude: { domain: [...new Set([...criteria.excluded_domains, ...exclude, ...out.map((c) => c.domain)])].slice(0, 100) } },
      limit: 100,
    };
    log.tried++;
    try {
      const r = await fetch("https://api.hunter.io/v2/discover", {
        method: "POST",
        headers: { "content-type": "application/json", "X-API-KEY": process.env.HUNTER_API_KEY! },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20000),
      });
      if (r.status === 403 || r.status === 401) { log.note = "Hunter Discover is not available on this plan or key"; break; }
      if (r.status === 429) { log.note = "Hunter rate limit reached"; break; }
      if (!r.ok) { log.note = `Hunter Discover HTTP ${r.status}`; continue; }
      const j = (await r.json()) as { data?: { domain: string; organization?: string }[] };
      for (const x of j.data ?? []) {
        const d = rootDomain(x.domain ?? "");
        if (isCandidateDomain(d) && !out.some((c) => c.domain === d)) out.push({ domain: d, name: x.organization, tool: "hunter_discover" });
      }
    } catch (e) { log.note = `Hunter Discover failed: ${(e as Error).message}`; break; }
  }
  log.found = out.length;
  return out;
}

/* ---------------- tool 2: Serper (Google web search) ---------------- */
async function viaSerper(verticals: { key: string; label: string }[], criteria: IcpCriteria, need: number, log: ToolLog): Promise<Cand[]> {
  if (!hasSerper()) { log.note = "Skipped: no Serper key"; return []; }
  const out: Cand[] = [];
  for (let i = 0; i < MAX_SERPER_SEARCHES() && out.length < need * 2; i++) {
    const v = verticals[i % verticals.length];
    const place = await nextPlace("serper", v.key, criteria);
    if (!place) continue;
    if (!(await claimSearch(`serper|${v.key}|${place}`))) continue;
    const kw = keywordText(criteria);
    const q = `${v.label} firm ${place} ${criteria.target_geographies.includes("US") ? "United States" : ""} "employees" headquarters${kw ? ` (${kw})` : ""}`.replace(/\s+/g, " ").trim();
    log.tried++;
    try {
      for (const r of await serperSearch(q, { num: 10 })) {
        const d = rootDomain(r.link);
        if (isCandidateDomain(d) && !out.some((c) => c.domain === d)) out.push({ domain: d, tool: "serper" });
      }
    } catch (e) { log.note = `Serper failed: ${(e as Error).message}`; break; }
  }
  log.found = out.length;
  return out;
}

/* ---------------- tool 3: Gemini + Google Search grounding ---------------- */
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
async function viaGemini(verticals: { key: string; label: string }[], criteria: IcpCriteria, need: number, log: ToolLog): Promise<Cand[]> {
  if (!hasGemini()) { log.note = "Skipped: no Gemini key"; return []; }
  const out: Cand[] = [];
  for (let i = 0; i < MAX_GEMINI_CALLS && out.length < need * 2; i++) {
    const v = verticals[i % verticals.length];
    const place = await nextPlace("gemini", v.key, criteria);
    if (!place) continue;
    if (!(await claimSearch(`gemini|${v.key}|${place}`))) continue;
    log.tried++;
    try {
      const a = await geminiGrounded({
        system: `You have Google Search. List real ${v.label} companies from the search results only. Reply with ONLY lines in exactly this form, nothing else:\nCOMPANY: <name> | DOMAIN: <the company's own website domain>\nNever invent a company or a domain.`,
        prompt: `${v.label} firms headquartered in ${place}${criteria.target_geographies.includes("US") ? ", United States" : ""} with ${criteria.min_employees}${criteria.max_employees > 0 ? ` to ${criteria.max_employees}` : "+"} employees${criteria.discovery_keywords.length ? ` (related to: ${criteria.discovery_keywords.slice(0, 4).join(", ")})` : ""}. Up to 15 companies.`,
      });
      // A line counts only if Google marked it as backed by search results.
      const backed = (line: string) => a.supports.some((s) => { const t = norm(s.text); return t.length >= 8 && (norm(line).includes(t) || t.includes(norm(line))); });
      for (const line of a.text.split("\n")) {
        const m = line.match(/COMPANY:\s*(.+?)\s*\|\s*DOMAIN:\s*([a-z0-9.-]+\.[a-z]{2,})/i);
        if (!m || !a.sources.length || !backed(line)) continue;
        const d = rootDomain(m[2]);
        if (isCandidateDomain(d) && !out.some((c) => c.domain === d)) out.push({ domain: d, name: m[1], tool: "gemini_search" });
      }
    } catch (e) { log.note = `Gemini search failed: ${(e as Error).message}`; break; }
  }
  log.found = out.length;
  return out;
}

/* ---------------- run ---------------- */

/** True while any of the run's websites are still waiting to be scanned or being scanned right now. */
export async function runIsActive(runId: string): Promise<boolean> {
  const now = new Date();
  const n = await db.scrapeQueue.count({
    where: { runId, OR: [{ status: "scraping" }, { status: "queued", OR: [{ notBefore: null }, { notBefore: { lte: now } }] }] },
  });
  return n > 0;
}

export async function startDiscovery(opts: { count?: number } = {}): Promise<DiscoverResult> {
  const want = Math.max(1, Math.min(MAX_FIND, Math.round(opts.count ?? MAX_FIND)));
  const open = await db.discoveryRun.findFirst({ where: { status: "running" }, orderBy: { createdAt: "desc" } });
  if (open && (await runIsActive(open.id))) throw new Error("A search for new companies is still being scanned. Wait for it to finish first.");
  if (open) await db.discoveryRun.update({ where: { id: open.id }, data: { status: "done", finishedAt: new Date() } });

  const icp = await getIcp();
  const verticals = icp.target_verticals.filter((v) => v.key !== "other").map((v) => ({ key: v.key, label: v.label }));
  if (!verticals.length) throw new Error('Your ICP has no industries to search. Add one under "Who We Target".');

  const logs: ToolLog[] = [
    { tool: "hunter_discover", tried: 0, found: 0, queued: 0 },
    { tool: "serper", tried: 0, found: 0, queued: 0 },
    { tool: "gemini_search", tried: 0, found: 0, queued: 0 },
  ];
  const finders = [viaHunter, viaSerper, viaGemini];
  const fresh: Cand[] = [];
  let skippedKnown = 0;
  const seen = new Set<string>();
  const stems = await knownStems();
  let excludedCount = 0;

  for (const [i, find] of finders.entries()) {
    if (fresh.length >= want) { logs[i].note ||= "Not needed: enough companies were already found"; continue; }
    const cands = (await find(verticals, icp.criteria, want - fresh.length, logs[i])).filter((c) => !seen.has(c.domain));
    const known = await knownSet(cands.map((c) => c.domain));
    for (const c of cands) {
      seen.add(c.domain);
      if (!fitsCountry(c.domain, icp.criteria)) continue;
      if (exclusionReason(icp.criteria, c.name, c.domain)) { excludedCount++; continue; } // your exclusion list, read live on every run
      if (known.has(c.domain) || stems.has(domainStem(c.domain))) { skippedKnown++; continue; }
      if (fresh.length < want) { fresh.push(c); logs[i].queued++; stems.add(domainStem(c.domain)); }
    }
  }

  const run = await db.discoveryRun.create({ data: { wanted: want, status: fresh.length ? "running" : "done", finishedAt: fresh.length ? null : new Date() } });
  let queued = 0;
  for (const c of fresh) {
    try { await db.scrapeQueue.create({ data: { domain: c.domain, runId: run.id } }); queued++; } catch { skippedKnown++; } // lost a race: already queued
  }
  const extra = excludedCount ? ` ${excludedCount} matched your exclusion rules and were skipped.` : "";
  const note = !fresh.length
    ? `No new companies found. ${skippedKnown ? `${skippedKnown} result(s) were already known and skipped. ` : ""}${excludedCount ? `${excludedCount} matched your exclusion rules. ` : ""}Add website addresses by hand with "Add websites to scan", or loosen your ICP, or try again later.`
    : queued < want
      ? `Found ${queued} new compan${queued === 1 ? "y" : "ies"} (asked for ${want}); the rest of the results were already known or excluded.${extra}`
      : `Found ${queued} new companies to scan.${extra}`;
  await db.discoveryRun.update({ where: { id: run.id }, data: { queued, skippedKnown, tools: JSON.stringify(logs), note } });
  return { runId: run.id, wanted: want, queued, skippedKnown, tools: logs, note };
}

/** Latest run (or a given one) with each website's outcome, for the progress panel. */
export async function discoveryStatus(runId?: string) {
  const run = runId ? await db.discoveryRun.findUnique({ where: { id: runId } }) : await db.discoveryRun.findFirst({ orderBy: { createdAt: "desc" } });
  if (!run) return null;
  const items = await db.scrapeQueue.findMany({ where: { runId: run.id }, orderBy: { createdAt: "asc" } });
  const companies = await db.company.findMany({
    where: { domain: { in: items.map((i) => i.domain) } },
    select: { id: true, name: true, domain: true, icpScore: true, shortlistStatus: true, employeeCount: true, revenueUsdM: true, hqCountry: true, hunterEnrichedAt: true, _count: { select: { contacts: true } }, draft: { select: { id: true } } },
  });
  const byDomain = new Map(companies.map((c) => [c.domain, c]));
  const rows = items.map((i) => {
    const c = byDomain.get(i.domain);
    return {
      domain: i.domain,
      status: i.status,
      attempts: i.attempts,
      error: i.lastError,
      retryAt: i.notBefore,
      company: c ? { id: c.id, name: c.name, icpScore: c.icpScore, fit: c.shortlistStatus, employees: c.employeeCount, revenueUsdM: c.revenueUsdM, hq: c.hqCountry, contacts: c._count.contacts, drafted: !!c.draft } : null,
    };
  });
  const active = await runIsActive(run.id);
  if (run.status === "running" && !active) await db.discoveryRun.update({ where: { id: run.id }, data: { status: "done", finishedAt: new Date() } });
  const scanned = rows.filter((r) => r.company && r.company.icpScore != null).length;
  return {
    run: { ...run, status: run.status === "running" && !active ? "done" : run.status, tools: parseJSON<ToolLog[]>(run.tools, []) },
    rows,
    counts: {
      total: rows.length,
      scanned,
      fit: rows.filter((r) => r.company?.fit === "shortlisted").length,
      notFit: rows.filter((r) => r.company && r.company.icpScore != null && r.company.fit !== "shortlisted").length,
      failed: rows.filter((r) => r.status === "failed").length,
      waiting: rows.filter((r) => !r.company || r.company.icpScore == null).length - rows.filter((r) => r.status === "failed").length,
    },
    active,
  };
}
