import * as cheerio from "cheerio";
import { Type } from "@google/genai";
import { db, parseJSON } from "./db";
import { geminiJSON, hasGemini } from "./gemini";
import { hasSerper, serperSearch } from "./serper";
import { fetchHtml, htmlToText, isValidDomain, randBetween, rootDomain, sleep } from "./scraper";
import { strictMode } from "./strict";
import { runInBackground } from "./background";
import { CATEGORY_LABELS, COMPETITOR_CATEGORIES, STARTER_COMPETITORS, STARTER_SECTORS, STARTER_WHITESPACE } from "../config/competitors-seed";

/** Recurring refresh interval for competitor profiles. */
export const SYNC_DAYS = 5;
export const SYNC_MS = SYNC_DAYS * 24 * 60 * 60 * 1000;
const RETRY_MS = 24 * 60 * 60 * 1000; // a failed sync is retried after a day, not on every tab load

const delayRange = (): [number, number] => [Number(process.env.COMPETITOR_DELAY_MIN_MS ?? 2000), Number(process.env.COMPETITOR_DELAY_MAX_MS ?? 5000)];

/* ------------------------------------------------------------------ */
/* Seeding                                                             */
/* ------------------------------------------------------------------ */

/** Seeds the Top 10 starter profiles and the starter whitespace synthesis on first use. */
export async function ensureCompetitorSeed() {
  if (strictMode()) return ensureCompetitorSeedStrict();
  if ((await db.competitor.count()) === 0) {
    for (const s of STARTER_COMPETITORS) {
      await db.competitor.create({
        data: {
          name: s.name, domain: s.domain, category: s.category, isSeed: true, seedNotes: s.notes,
          targetIcpSummary: s.icp, pricingModelSummary: s.pricing,
          strongPoints: JSON.stringify(s.strong), weakPoints: JSON.stringify(s.weak),
          sortmentWedge: s.wedge, whitespaceScore: s.score, whitespaceRationale: s.rationale, analysisSource: "starter",
          sectorsServed: JSON.stringify(STARTER_SECTORS[s.domain] ?? []),
        },
      });
    }
  }
  // Backfill sector tags on starter rows created before this field existed (never overwrites analyzed/edited values).
  for (const c of await db.competitor.findMany({ where: { isSeed: true, sectorsServed: "[]" }, select: { id: true, domain: true } })) {
    const tags = STARTER_SECTORS[c.domain];
    if (tags) await db.competitor.update({ where: { id: c.id }, data: { sectorsServed: JSON.stringify(tags) } });
  }
  await getSettings();
  if (!(await db.marketWhitespace.findUnique({ where: { id: "singleton" } }))) {
    await db.marketWhitespace.create({
      data: {
        id: "singleton",
        underservedSegments: JSON.stringify(STARTER_WHITESPACE.underserved_segments),
        unmetProductGaps: JSON.stringify(STARTER_WHITESPACE.unmet_product_gaps),
        pricingModelGaps: JSON.stringify(STARTER_WHITESPACE.pricing_model_gaps),
        recommendedGtmWedges: JSON.stringify(STARTER_WHITESPACE.recommended_gtm_wedges),
        summary: STARTER_WHITESPACE.summary,
        source: "starter",
      },
    });
  }
}

/**
 * Real-data mode: seed only the list of WHO to analyze (name, domain, category). The starter profiles (strengths, weaknesses,
 * pricing notes, sectors, wedges, scores) and the starter market synthesis are unverified text, so they are not stored as facts.
 * Any starter content already in the database is cleared. Real content arrives only from a scrape.
 */
async function ensureCompetitorSeedStrict() {
  if ((await db.competitor.count()) === 0) {
    for (const s of STARTER_COMPETITORS)
      await db.competitor.create({ data: { name: s.name, domain: s.domain, category: s.category, isSeed: true, analysisSource: "pending" } });
  }
  await db.competitor.updateMany({
    where: { analysisSource: "starter" },
    data: { analysisSource: "pending", seedNotes: null, targetIcpSummary: null, pricingModelSummary: null, strongPoints: "[]", weakPoints: "[]", scrapedCaseStudies: "[]", reviewQuotes: "[]", sortmentWedge: null, whitespaceScore: null, whitespaceRationale: null, sectorsServed: "[]" },
  });
  // Rows scraped without Gemini ("mock") still hold starter text merged with the real scrape. Keep only what was scraped:
  // review/community signals, case-study links, and the pricing page's own figures. Drop strengths, wedge, ICP, sectors, scores.
  for (const r of await db.competitor.findMany({ where: { analysisSource: "mock" } })) {
    const weak = (JSON.parse(r.weakPoints || "[]") as string[]).filter((w) => w.startsWith("Reviewer/community signal:"));
    const pricing = (r.pricingModelSummary ?? "").match(/Pricing page mentions:.*$/)?.[0] ?? null;
    const clean = {
      strongPoints: "[]", weakPoints: JSON.stringify(weak), targetIcpSummary: null, pricingModelSummary: pricing,
      sortmentWedge: null, whitespaceScore: null, whitespaceRationale: null, sectorsServed: "[]", seedNotes: null,
    };
    const dirty = r.strongPoints !== "[]" || r.sortmentWedge !== null || r.targetIcpSummary !== null || r.sectorsServed !== "[]" || r.weakPoints !== clean.weakPoints || r.pricingModelSummary !== pricing;
    if (dirty) await db.competitor.update({ where: { id: r.id }, data: clean });
  }
  const ws = await db.marketWhitespace.findUnique({ where: { id: "singleton" } });
  const empty = { underservedSegments: "[]", unmetProductGaps: "[]", pricingModelGaps: "[]", recommendedGtmWedges: "[]", summary: "Not synthesized yet. Refresh the competitors first.", source: "none" };
  if (!ws) await db.marketWhitespace.create({ data: { id: "singleton", ...empty } });
  else if (ws.source === "starter") await db.marketWhitespace.update({ where: { id: "singleton" }, data: empty });
  await getSettings();
}

export async function addCompetitor(input: { name: string; domain: string; category: string; notes?: string }) {
  const name = input.name.trim();
  const domain = rootDomain(input.domain);
  if (!name) throw new Error("name is required");
  if (!isValidDomain(domain)) throw new Error(`"${input.domain}" is not a valid domain`);
  if (!(COMPETITOR_CATEGORIES as readonly string[]).includes(input.category)) throw new Error(`category must be one of ${COMPETITOR_CATEGORIES.join(", ")}`);
  if (await db.competitor.findUnique({ where: { domain } })) throw new Error(`${domain} is already tracked`);
  return db.competitor.create({ data: { name, domain, category: input.category, seedNotes: input.notes?.trim() || null, analysisSource: "pending" } });
}

/* ------------------------------------------------------------------ */
/* Crawl: website pages                                                */
/* ------------------------------------------------------------------ */

type Kind = "home" | "customers" | "pricing" | "integrations";
const PATHS: Record<Kind, string[]> = {
  home: ["/"],
  customers: ["/customers", "/case-studies", "/customer-stories", "/resources/case-studies", "/customer-success"],
  pricing: ["/pricing", "/plans", "/pricing-plans"],
  integrations: ["/integrations", "/marketplace", "/partners"],
};
// Best-effort hints where the relevant product page is not at the generic path.
const PATH_HINTS: Record<string, Partial<Record<Kind, string[]>>> = {
  "hubspot.com": { pricing: ["/pricing/marketing/enterprise", "/pricing/marketing"], customers: ["/case-studies"] },
  "salesforce.com": { home: ["/products/marketing-cloud/overview/"], pricing: ["/editions-pricing/marketing/"], customers: ["/customer-success-stories/"] },
  "servicetitan.com": { home: ["/marketing-pro"], pricing: ["/pricing", "/marketing-pro"] },
  "mailchimp.com": { customers: ["/resources/case-studies/", "/case-studies/"] },
  "lawmatics.com": { customers: ["/customers", "/case-studies"] },
};

interface Snap {
  url: string;
  kind: string;
  text: string;
  themes?: string[];
}

function extras(html: string, baseUrl: string, kind: Kind): string {
  const $ = cheerio.load(html);
  const out: string[] = [];
  const meta = $('meta[name="description"]').attr("content") || $('meta[property="og:description"]').attr("content");
  if (meta) out.push(`META DESCRIPTION: ${meta.trim()}`);
  if (kind === "home" || kind === "customers") {
    const links = new Map<string, string>();
    $("a[href]").each((_, el) => {
      const href = $(el).attr("href") ?? "";
      const text = $(el).text().replace(/\s+/g, " ").trim();
      if (!/(case-stud|customer-stor|customers\/|success-stor|\/stories)/i.test(href) || text.length < 3 || text.length > 160) return;
      try { links.set(new URL(href, baseUrl).toString(), text); } catch { /* bad href */ }
    });
    if (links.size) out.push("CASE STUDY LINKS:\n" + [...links.entries()].slice(0, 25).map(([u, t]) => `CASE STUDY LINK: ${t} -> ${u}`).join("\n"));
    const logos = new Set<string>();
    $("img[alt]").each((_, el) => {
      const alt = ($(el).attr("alt") ?? "").replace(/\blogo\b/i, "").replace(/\s+/g, " ").trim();
      if (alt.length >= 2 && alt.length <= 40 && !/^(image|icon|hero|banner|screenshot|photo)/i.test(alt)) logos.add(alt);
    });
    if (logos.size) out.push(`CUSTOMER LOGOS (img alt): ${[...logos].slice(0, 40).join(", ")}`);
  }
  return out.join("\n");
}

async function crawlSite(domain: string, pause: () => Promise<void>): Promise<Snap[]> {
  const snaps: Snap[] = [];
  const hints = PATH_HINTS[domain] ?? {};
  for (const kind of Object.keys(PATHS) as Kind[]) {
    const paths = [...(hints[kind] ?? []), ...PATHS[kind]];
    let misses = 0;
    for (const p of paths) {
      if (misses >= 3) break; // don't hammer a site that has no such page
      const url = `https://${domain}${p}`;
      await pause();
      const html = await fetchHtml(url, { retries: 2 });
      if (!html) { misses++; continue; }
      const { text } = htmlToText(html);
      if (text.length < 120) { misses++; continue; }
      const ex = extras(html, url, kind);
      snaps.push({ url, kind, text: (ex ? ex + "\n" : "") + text });
      break;
    }
  }
  return snaps;
}

/* ------------------------------------------------------------------ */
/* Crawl: public review + community pain signals                       */
/* ------------------------------------------------------------------ */

export const THEMES: Record<string, { label: string; re: RegExp }> = {
  steep_learning_curve: { label: "Steep learning curve", re: /learning curve|steep|hard to (use|learn)|not intuitive|clunky|overwhelming|complicated|complex/i },
  implementation_time: { label: "Long implementation / onboarding", re: /implementation|onboarding|took (months|weeks)|months to (set ?up|implement|launch)|set ?up time|professional services/i },
  shelfware: { label: "Unused features / shelfware", re: /unused|shelfware|don'?t use|paying for features|bloated|too many features|never use/i },
  pricing_overages: { label: "Pricing overages / no rollover", re: /overage|expensive|price (increase|hike)|per contact|rollover|credits?|renewal|auto-?renew|locked in|contract/i },
  syncing_issues: { label: "Syncing / integration issues", re: /sync(ing)?\b|integration (issue|problem|broke|bug)|data (mismatch|discrepanc)|duplicates?\b/i },
  poor_deliverability: { label: "Poor deliverability", re: /deliverability|spam folder|bounce|blacklist|inbox placement/i },
};
const themesOf = (t: string) => Object.entries(THEMES).filter(([, v]) => v.re.test(t)).map(([k]) => k);

/** "HubSpot Marketing Hub Enterprise" -> ["HubSpot Marketing"]; "Clio Grow / Lawmatics" -> ["Clio Grow","Lawmatics"] */
const brands = (name: string) => name.split("/").map((p) => p.trim().split(/\s+/).slice(0, 2).join(" ")).filter(Boolean);

const hostLabel = (url: string) => {
  try {
    const h = new URL(url).hostname.replace(/^www\./, "");
    return /g2\.com$/.test(h) ? "G2" : /capterra\.com$/.test(h) ? "Capterra" : /reddit\.com$/.test(h) ? "Reddit" : h;
  } catch { return "web"; }
};

function parseFeed(xml: string): { title: string; desc: string; link: string }[] {
  const $ = cheerio.load(xml, { xmlMode: true });
  const nodes = $("item").length ? $("item") : $("entry");
  return nodes.toArray().map((el) => {
    const n = $(el);
    const raw = n.find("description").first().text() || n.find("content").first().text() || n.find("summary").first().text();
    const desc = raw ? cheerio.load(raw).text() : "";
    return {
      title: n.find("title").first().text().trim(),
      desc: desc.replace(/\s+/g, " ").trim(),
      link: n.find("link").first().text().trim() || n.find("link").first().attr("href") || "",
    };
  });
}

type Item = { title: string; desc: string; link: string };
interface Feed {
  kind: "review" | "community";
  url?: string;
  headers?: Record<string, string>;
  parse?: (body: string) => Item[];
  /** Custom fetcher (used for the Serper API, which is a POST). */
  run?: () => Promise<Item[]>;
  /** Results whose link host does not match are dropped (search engines return off-topic junk). */
  host?: RegExp;
  /** Keep only snippets that match a pain-signal theme (for noisy general-purpose sources). */
  taggedOnly?: boolean;
}
const strip = (s: string) => cheerio.load(`<p>${s ?? ""}</p>`).text().replace(/\s+/g, " ").trim();

/**
 * Collects public review / community snippets about a vendor. Sources, best first:
 *  - Serper.dev (SERPER_API_KEY): Google results for G2 / Capterra / Reddit review and complaint snippets
 *  - Hacker News (Algolia API, keyless): public community comments
 *  - Bing RSS + Reddit RSS (keyless, best effort: often rate-limited or low quality, so strictly host-filtered)
 * Only snippets that actually mention the vendor are kept, and untagged ones are capped.
 */
async function mineReviews(name: string, pause: () => Promise<void>, ownDomain?: string): Promise<Snap[]> {
  const bs = brands(name);
  const or = (q: (b: string) => string) => (bs.length > 1 ? `(${bs.map(q).join(" OR ")})` : q(bs[0]));
  const bing = (q: string) => `https://www.bing.com/search?format=rss&count=15&q=${encodeURIComponent(q)}`;
  const pain = '("steep learning curve" OR expensive OR implementation OR overage OR deliverability OR "unused features")';
  const serper = (q: string) => async (): Promise<Item[]> =>
    (await serperSearch(q, { num: 10 })).map((r) => ({ title: strip(r.title), desc: strip(r.snippet), link: r.link }));
  const parseHn = (body: string): Item[] => {
    try {
      const j = JSON.parse(body) as { hits?: { objectID: string; comment_text?: string; story_title?: string }[] };
      return (j.hits ?? []).filter((h) => h.comment_text).map((h) => ({ title: strip(h.story_title ?? "Hacker News comment"), desc: strip(h.comment_text!), link: `https://news.ycombinator.com/item?id=${h.objectID}` }));
    } catch { return []; }
  };

  const feeds: Feed[] = [];
  if (hasSerper()) {
    const B = or((b) => `"${b}"`);
    feeds.push(
      { kind: "review", run: serper(`${B} reviews cons site:g2.com`), host: /(^|\.)g2\.com$/ },
      { kind: "review", run: serper(`${B} reviews cons site:capterra.com`), host: /(^|\.)capterra\.com$/ },
      { kind: "community", run: serper(`${B} site:reddit.com ${pain}`), host: /(^|\.)reddit\.com$/ },
      // Other genuine review sites only (not vendor/consultant blogs or LinkedIn posts).
      { kind: "review", run: serper(`${B} reviews cons (site:trustradius.com OR site:softwareadvice.com OR site:getapp.com OR site:trustpilot.com OR site:gartner.com)`), host: /(^|\.)(trustradius|softwareadvice|getapp|trustpilot|gartner)\.com$/, taggedOnly: true },
    );
  } else {
    feeds.push(
      { kind: "review", url: bing(`${or((b) => `"${b}"`)} reviews cons site:g2.com`), parse: parseFeed, host: /(^|\.)(g2|capterra)\.com$/ },
      { kind: "community", url: `https://www.reddit.com/search.rss?q=${encodeURIComponent(`${or((b) => `"${b}"`)} (expensive OR "learning curve" OR implementation OR overage OR deliverability OR sync)`)}&sort=relevance&t=year&limit=15`, parse: parseFeed, host: /(^|\.)reddit\.com$/ },
    );
  }
  // Keyless, reliable community source.
  feeds.push({ kind: "community", url: `https://hn.algolia.com/api/v1/search?tags=comment&hitsPerPage=60&query=${encodeURIComponent(bs[0])}`, parse: parseHn, taggedOnly: true });

  const out: Snap[] = [];
  const seen = new Set<string>();
  const key = bs[0].split(" ")[0].toLowerCase();
  for (const f of feeds) {
    await pause();
    let items: Item[] = [];
    if (f.run) {
      try { items = await f.run(); } catch { continue; }
    } else {
      const body = await fetchHtml(f.url!, { retries: 2, headers: f.headers });
      if (!body) continue;
      items = f.parse!(body);
    }
    let untagged = 0;
    let kept = 0;
    for (const it of items) {
      if (kept >= 12) break;
      let host = "";
      try { host = new URL(it.link).hostname; } catch { continue; }
      if (f.host && !f.host.test(host)) continue;
      if (ownDomain && (host === ownDomain || host.endsWith(`.${ownDomain}`))) continue; // the vendor's own pages are not reviews
      const text = `${it.title}. ${it.desc}`.replace(/\s+/g, " ").trim().slice(0, 700);
      if (!it.link || seen.has(it.link) || !text.toLowerCase().includes(key)) continue; // must actually be about this vendor
      const themes = themesOf(text);
      if (!themes.length && (f.taggedOnly || ++untagged > 2)) continue;
      seen.add(it.link);
      kept++;
      out.push({ url: it.link, kind: f.kind, text, themes });
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Analysis (Gemini structured output, with a heuristic fallback)      */
/* ------------------------------------------------------------------ */

interface RawAnalysis {
  target_icp_summary: string;
  pricing_model_summary: string;
  case_studies: { client_name: string; vertical: string; claimed_outcome: string; source_url: string }[];
  strong_points: string[];
  weak_points: string[];
  review_quotes: { quote: string; source: string; source_url: string; theme: string }[];
  sortment_wedge: string;
  sectors_served: string[];
  whitespace_score: number;
  whitespace_rationale: string;
}

const ANALYSIS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    target_icp_summary: { type: Type.STRING },
    pricing_model_summary: { type: Type.STRING },
    case_studies: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: { client_name: { type: Type.STRING }, vertical: { type: Type.STRING }, claimed_outcome: { type: Type.STRING }, source_url: { type: Type.STRING } },
        required: ["client_name", "vertical", "claimed_outcome", "source_url"],
      },
    },
    strong_points: { type: Type.ARRAY, items: { type: Type.STRING } },
    weak_points: { type: Type.ARRAY, items: { type: Type.STRING } },
    review_quotes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: { quote: { type: Type.STRING }, source: { type: Type.STRING }, source_url: { type: Type.STRING }, theme: { type: Type.STRING, enum: Object.keys(THEMES) } },
        required: ["quote", "source", "source_url", "theme"],
      },
    },
    sortment_wedge: { type: Type.STRING },
    sectors_served: { type: Type.ARRAY, items: { type: Type.STRING } },
    whitespace_score: { type: Type.NUMBER },
    whitespace_rationale: { type: Type.STRING },
  },
  required: ["target_icp_summary", "pricing_model_summary", "case_studies", "strong_points", "weak_points", "review_quotes", "sortment_wedge", "sectors_served", "whitespace_score", "whitespace_rationale"],
};

const ANALYSIS_SYSTEM = `You are a competitive-intelligence analyst for Sortment, an AI-native lifecycle marketing and customer-data platform for US traditional service enterprises (accounting/tax, legal, home services/trades, hospitality, med-spa, PE-backed roll-ups). Sortment sits on top of existing data (spreadsheets, email, Clio/TaxDome/Karbon/ServiceTitan/CCH) with ZERO migration, runs lifecycle outreach with AI agents, and syncs high-LTV profiles to Meta/Google to lower CAC. Its buyers are lean 1-4 person marketing teams.
Benchmark ONE competitor from the evidence provided (website pages, G2/Capterra/Reddit snippets).
Rules:
- Use ONLY the provided evidence and the analyst notes. Never invent customers, metrics, prices, quotes or URLs. If something is not in the evidence, leave it out (case_studies may be an empty array).
- case_studies: real named customers with the claimed outcome metric exactly as stated on the page (e.g. "3x increase in ..."). source_url must be one of the provided URLs.
- weak_points: 3-5 concrete buyer complaints or limitations, grounded in review/community snippets or in facts on the pricing/implementation pages (steep learning curve, long implementation, unused features/shelfware, pricing overages/no rollover, syncing issues, poor deliverability, rigid contracts).
- review_quotes: VERBATIM excerpts (max 40 words each) copied from the provided review/community snippets, with that snippet's source_url. Never paraphrase.
- strong_points: 3-5 concrete strengths.
- sectors_served: 2-4 concise sector pills (1-3 words each, e.g. "Consumer Tech", "Home Services", "Law Firms") naming the industries this competitor ACTUALLY serves, grounded in its homepage positioning, customer logos and case studies. Do not list a sector without evidence; do not list generic words like "Businesses".
- sortment_wedge: 1-2 sentences, a positioning hook for how Sortment wins vs this competitor (zero migration + AI agents + lean team). It will be reused inside outreach emails, so it MUST NOT name or disparage the competitor.
- whitespace_score (0-100): how POORLY this competitor serves lean 1-4 person marketing teams at traditional US service enterprises (consider admin/engineering requirements, price floor, warehouse dependence, vertical-software connectors, setup time). Higher = more whitespace for Sortment. Give a one-sentence whitespace_rationale.`;

function buildEvidence(c: { name: string; domain: string; category: string; seedNotes: string | null }, snaps: Snap[]) {
  const pages = snaps.filter((s) => !["review", "community"].includes(s.kind));
  const reviews = snaps.filter((s) => ["review", "community"].includes(s.kind));
  const parts = [
    `Competitor: ${c.name} (${c.domain}); category: ${CATEGORY_LABELS[c.category] ?? c.category}`,
    c.seedNotes ? `Analyst notes (the user's own domain knowledge, unverified; prefer scraped evidence): ${c.seedNotes}` : "",
    "\nWEBSITE PAGES:",
    ...pages.map((s) => `### [${s.kind}] ${s.url}\n${s.text.slice(0, 3500)}`),
    "\nREVIEW & COMMUNITY SNIPPETS:",
    ...(reviews.length ? reviews.slice(0, 40).map((s) => `- [${hostLabel(s.url)}] [themes: ${(s.themes ?? []).join(",") || "none"}] ${s.text} (${s.url})`) : ["(none retrieved)"]),
    `\nAllowed source URLs: ${snaps.map((s) => s.url).join(" | ")}`,
  ];
  return parts.filter(Boolean).join("\n").slice(0, 30000);
}

const norm = (s: string) => s.toLowerCase().replace(/[“”"'`’]/g, "").replace(/\s+/g, " ").trim();

/** Keep only quotes that literally appear in a scraped snippet (grounding guard). */
function groundQuotes(quotes: RawAnalysis["review_quotes"], snaps: Snap[]) {
  const pool = snaps.filter((s) => ["review", "community"].includes(s.kind));
  const out: { quote: string; source: string; source_url: string; theme: string }[] = [];
  for (const q of quotes ?? []) {
    const nq = norm(q.quote ?? "");
    if (nq.length < 12) continue;
    const hit = pool.find((s) => norm(s.text).includes(nq));
    if (!hit) continue;
    out.push({ quote: q.quote.trim(), source: hostLabel(hit.url), source_url: hit.url, theme: hit.themes?.[0] ?? q.theme });
  }
  return out.slice(0, 8);
}

function groundCases(cases: RawAnalysis["case_studies"], domain: string, snaps: Snap[]) {
  const urls = new Set(snaps.map((s) => s.url));
  const fallback = snaps.find((s) => s.kind === "customers")?.url ?? snaps.find((s) => s.kind === "home")?.url ?? `https://${domain}`;
  const out: { client_name: string; vertical: string; claimed_outcome: string; source_url: string }[] = [];
  for (const c of cases ?? []) {
    if (!c.client_name?.trim() || !c.claimed_outcome?.trim()) continue;
    let ok = urls.has(c.source_url);
    if (!ok) { try { ok = new URL(c.source_url).hostname.endsWith(domain); } catch { ok = false; } }
    out.push({ ...c, vertical: c.vertical || "unknown", source_url: ok ? c.source_url : fallback });
  }
  return out.slice(0, 10);
}

/** Heuristic fallback: real scraped data where it can be extracted without an LLM, existing profile text otherwise. */
function mockAnalyze(c: { domain: string; weakPoints: string; pricingModelSummary: string | null }, snaps: Snap[]): Partial<RawAnalysis> & { weak_points: string[] } {
  const caseLines = snaps.flatMap((s) => s.text.split("\n").filter((l) => l.startsWith("CASE STUDY LINK:")));
  const cases = caseLines
    .map((l) => {
      const m = l.match(/^CASE STUDY LINK: (.*) -> (https?:\S+)$/);
      if (!m) return null;
      const text = m[1];
      if (!/(\d+\s?%|\b\d+(\.\d+)?x\b|\$\s?\d|\b\d+\s?(hours|days|weeks|months)\b)/i.test(text)) return null;
      return { client_name: text.split(/\s[-–—|:]\s/)[0].slice(0, 60), vertical: "unknown", claimed_outcome: text, source_url: m[2] };
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .slice(0, 8);

  const reviews = snaps.filter((s) => ["review", "community"].includes(s.kind));
  const seenQuote = new Set<string>();
  const quotes = reviews
    .filter((s) => s.themes?.length)
    .filter((s) => { const k = norm(s.text).slice(0, 80); if (seenQuote.has(k)) return false; seenQuote.add(k); return true; }) // same snippet often appears on several review pages
    .slice(0, 8)
    .map((s) => ({ quote: s.text.slice(0, 300), source: hostLabel(s.url), source_url: s.url, theme: s.themes![0] }));

  const counts = new Map<string, number>();
  for (const s of reviews) for (const t of s.themes ?? []) counts.set(t, (counts.get(t) ?? 0) + 1);
  const kept = parseJSON<string[]>(c.weakPoints, []).filter((w) => !w.startsWith("Reviewer/community signal:"));
  const signals = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t, n]) => `Reviewer/community signal: ${THEMES[t].label} (${n} snippet${n > 1 ? "s" : ""})`);

  const price = snaps.find((s) => s.kind === "pricing")?.text.match(/\$\s?\d[\d,]*(\.\d+)?(\s?\/\s?(mo|month|yr|year))?/g);
  const base = (c.pricingModelSummary ?? "").replace(/\s*Pricing page mentions:.*$/, "");
  return {
    case_studies: cases,
    review_quotes: quotes,
    weak_points: [...kept, ...signals].slice(0, 6),
    pricing_model_summary: price?.length ? `${base} Pricing page mentions: ${[...new Set(price)].slice(0, 4).join(", ")}.`.trim() : base,
  };
}

interface StoredQuote { quote: string; source: string; source_url: string; theme: string; added_at?: string; new_in_sync?: boolean }

/** 2-4 concise sector pills, deduped and length-capped. */
function cleanSectors(xs: unknown): string[] {
  const out: string[] = [];
  for (const x of Array.isArray(xs) ? xs : []) {
    const t = String(x ?? "").replace(/\s+/g, " ").trim();
    if (t.length >= 2 && t.length <= 40 && !out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t);
  }
  return out.slice(0, 4);
}

const BIG_CAP = 80; // review/community snapshots kept per competitor (newest win)

/**
 * Crawl + mine + analyze one competitor and persist the result. Incremental by design:
 *  - website pages are refreshed (replaced)
 *  - review/community snippets are APPENDED (deduped by URL), never deleted, so previously verified evidence survives
 *  - review quotes are merged: old ones kept, quotes found in this cycle are flagged `new_in_sync` (only when a prior analysis existed)
 */
export async function analyzeCompetitor(id: string) {
  const c = await db.competitor.findUniqueOrThrow({ where: { id } });
  await db.competitor.update({ where: { id }, data: { status: "scraping", lastError: null } });
  const [minMs, maxMs] = delayRange();
  let requests = 0;
  const pause = async () => { if (requests++ > 0 && maxMs > 0) await sleep(randBetween(minMs, maxMs)); };

  try {
    const pages = await crawlSite(c.domain, pause);
    const fresh = await mineReviews(c.name, pause, c.domain);
    if (!pages.length && !fresh.length) throw new Error("No pages or reviews could be retrieved (site blocked, rate-limited or unreachable); existing profile kept");

    const existingRows = await db.competitorSnapshot.findMany({ where: { competitorId: id, kind: { in: ["review", "community"] } }, orderBy: { scrapedAt: "desc" } });
    const known = new Set(existingRows.map((s) => s.url));
    const added = fresh.filter((s) => !known.has(s.url));

    await db.competitorSnapshot.deleteMany({ where: { competitorId: id, kind: { notIn: ["review", "community"] } } });
    for (const s of [...pages, ...added])
      await db.competitorSnapshot.create({ data: { competitorId: id, url: s.url, kind: s.kind, text: s.text, themes: JSON.stringify(s.themes ?? []) } });
    const overflow = await db.competitorSnapshot.findMany({ where: { competitorId: id, kind: { in: ["review", "community"] } }, orderBy: { scrapedAt: "desc" }, skip: BIG_CAP, select: { id: true } });
    if (overflow.length) await db.competitorSnapshot.deleteMany({ where: { id: { in: overflow.map((o) => o.id) } } });

    const reviewPool: Snap[] = [
      ...added,
      ...existingRows.map((r) => ({ url: r.url, kind: r.kind, text: r.text, themes: parseJSON<string[]>(r.themes, []) })),
    ].slice(0, BIG_CAP);
    const snaps = [...pages, ...reviewPool];

    let data: Record<string, unknown>;
    let candidateQuotes: { quote: string; source: string; source_url: string; theme: string }[];
    if (hasGemini() && snaps.length) {
      const raw = await geminiJSON<RawAnalysis>({
        system: ANALYSIS_SYSTEM,
        prompt: buildEvidence(c, snaps),
        schema: ANALYSIS_SCHEMA,
        temperature: 0.2,
      });
      const strong = (raw.strong_points ?? []).map((x) => x.trim()).filter(Boolean).slice(0, 5);
      const weak = (raw.weak_points ?? []).map((x) => x.trim()).filter(Boolean).slice(0, 5);
      const sectors = cleanSectors(raw.sectors_served);
      candidateQuotes = groundQuotes(raw.review_quotes, snaps);
      data = {
        targetIcpSummary: raw.target_icp_summary || c.targetIcpSummary,
        pricingModelSummary: raw.pricing_model_summary || c.pricingModelSummary,
        scrapedCaseStudies: JSON.stringify(groundCases(raw.case_studies, c.domain, snaps)),
        strongPoints: strong.length ? JSON.stringify(strong) : c.strongPoints,
        weakPoints: weak.length ? JSON.stringify(weak) : c.weakPoints,
        sectorsServed: sectors.length ? JSON.stringify(sectors) : c.sectorsServed,
        sortmentWedge: raw.sortment_wedge || c.sortmentWedge,
        whitespaceScore: Math.max(0, Math.min(100, Math.round(Number(raw.whitespace_score) || c.whitespaceScore || 50))),
        whitespaceRationale: raw.whitespace_rationale || c.whitespaceRationale,
        analysisSource: "gemini",
      };
    } else {
      const m = mockAnalyze(c, snaps);
      candidateQuotes = m.review_quotes ?? [];
      data = {
        // Without Gemini, only replace case studies when this crawl actually found some (don't wipe earlier ones).
        ...(m.case_studies?.length ? { scrapedCaseStudies: JSON.stringify(m.case_studies) } : {}),
        weakPoints: JSON.stringify(m.weak_points),
        pricingModelSummary: m.pricing_model_summary || c.pricingModelSummary,
        analysisSource: snaps.length ? "mock" : c.analysisSource,
      };
    }

    // Merge quotes: keep everything previously verified, add what this cycle found (newest first).
    const now = new Date();
    const prev = parseJSON<StoredQuote[]>(c.reviewQuotes, []).map((q) => ({ ...q, new_in_sync: false }));
    const have = new Set(prev.map((q) => q.source_url));
    const fresh_q: StoredQuote[] = candidateQuotes
      .filter((q) => !have.has(q.source_url))
      .map((q) => ({ ...q, added_at: now.toISOString(), new_in_sync: !!c.lastAnalyzedAt }));
    const merged = [...fresh_q, ...prev].slice(0, 24);

    const totalReviews = await db.competitorSnapshot.count({ where: { competitorId: id, kind: { in: ["review", "community"] } } });
    await db.competitor.update({
      where: { id },
      data: {
        ...data,
        reviewQuotes: JSON.stringify(merged),
        status: "analyzed",
        lastAnalyzedAt: now,
        nextSyncAt: new Date(now.getTime() + SYNC_MS),
        pagesCount: pages.length || c.pagesCount,
        reviewCount: totalReviews,
        lastError: null,
      },
    });
    return { pages: pages.length, reviews: added.length, newQuotes: fresh_q.length, mode: hasGemini() ? "gemini" : "mock" };
  } catch (e) {
    await db.competitor.update({
      where: { id },
      data: { status: "failed", lastError: (e as Error).message.slice(0, 300), nextSyncAt: new Date(Date.now() + RETRY_MS) },
    });
    throw e;
  }
}

/* ------------------------------------------------------------------ */
/* Cross-competitor whitespace synthesis                               */
/* ------------------------------------------------------------------ */

const wsItem = {
  type: Type.OBJECT,
  properties: { title: { type: Type.STRING }, detail: { type: Type.STRING }, evidence_competitors: { type: Type.ARRAY, items: { type: Type.STRING } } },
  required: ["title", "detail", "evidence_competitors"],
};
const arr = { type: Type.ARRAY, items: wsItem };
const WS_SCHEMA = {
  type: Type.OBJECT,
  properties: { underserved_segments: arr, unmet_product_gaps: arr, pricing_model_gaps: arr, recommended_gtm_wedges: arr, summary: { type: Type.STRING } },
  required: ["underserved_segments", "unmet_product_gaps", "pricing_model_gaps", "recommended_gtm_wedges", "summary"],
};

export async function synthesizeWhitespace(): Promise<{ source: string; skipped?: string }> {
  await ensureCompetitorSeed();
  if (!hasGemini()) return { source: "kept", skipped: "GEMINI_API_KEY is not set, so the existing synthesis was kept. Add a key to synthesize from the analyzed profiles." };
  const comps = await db.competitor.findMany();
  const profiles = comps.map((c) => ({
    name: c.name, category: CATEGORY_LABELS[c.category] ?? c.category, evidence: c.analysisSource === "gemini" ? "scraped+reviews" : c.analysisSource === "mock" ? "scraped" : "analyst starter notes (unverified)",
    target_icp: c.targetIcpSummary, pricing: c.pricingModelSummary,
    strengths: parseJSON<string[]>(c.strongPoints, []), weaknesses: parseJSON<string[]>(c.weakPoints, []),
    review_friction: parseJSON<{ theme: string }[]>(c.reviewQuotes, []).map((q) => q.theme), whitespace_score: c.whitespaceScore,
  }));
  const raw = await geminiJSON<{
    underserved_segments: unknown[]; unmet_product_gaps: unknown[]; pricing_model_gaps: unknown[]; recommended_gtm_wedges: unknown[]; summary: string;
  }>({
    system: `You synthesize competitive whitespace for Sortment (AI-native lifecycle marketing + customer data platform; zero-migration, AI agents, lean 1-4 person marketing teams at traditional US service enterprises). Compare ALL competitor profiles and identify exact blank spaces that NEITHER legacy martech, warehouse-native tools, vertical incumbents NOR SMB email tools serve. Be specific, not generic. Ground every item in the profiles; evidence_competitors must list competitor names from the input. Provide 2-3 items per list, most important first. Profiles marked "unverified" are weaker evidence: say so in the summary if most are.`,
    prompt: JSON.stringify(profiles),
    schema: WS_SCHEMA,
    temperature: 0.3,
  });
  const names = new Set(comps.map((c) => c.name));
  const clean = (xs: unknown[]) =>
    (xs as { title?: string; detail?: string; evidence_competitors?: string[] }[])
      .filter((x) => x?.title && x?.detail)
      .map((x) => ({ title: x.title!, detail: x.detail!, evidence_competitors: (x.evidence_competitors ?? []).filter((n) => names.has(n)) }));
  await db.marketWhitespace.update({
    where: { id: "singleton" },
    data: {
      underservedSegments: JSON.stringify(clean(raw.underserved_segments)),
      unmetProductGaps: JSON.stringify(clean(raw.unmet_product_gaps)),
      pricingModelGaps: JSON.stringify(clean(raw.pricing_model_gaps)),
      recommendedGtmWedges: JSON.stringify(clean(raw.recommended_gtm_wedges)),
      summary: raw.summary,
      source: "gemini",
      synthesizedAt: new Date(),
    },
  });
  return { source: "gemini" };
}

/* ------------------------------------------------------------------ */
/* Background run with progress                                        */
/* ------------------------------------------------------------------ */

/* ---- Auto-sync settings and the 5-day due rule ---- */

export async function getSettings() {
  return db.competitorSettings.upsert({ where: { id: "singleton" }, update: {}, create: { id: "singleton" } });
}

type SyncState = { lastAnalyzedAt: Date | null; nextSyncAt: Date | null; status: string };

/** Due = never analyzed, or last analyzed >= 5 days ago. A failed sync waits out its 1-day retry gate first. */
export function isDue(c: SyncState, now = Date.now()) {
  if (c.status === "failed" && c.nextSyncAt && c.nextSyncAt.getTime() > now) return false;
  return !c.lastAnalyzedAt || now - c.lastAnalyzedAt.getTime() >= SYNC_MS;
}

/** next_sync_at per the 5-day rule: last_analyzed_at + 5 days (null = never analyzed, i.e. due now). */
export function nextSyncOf(c: SyncState): Date | null {
  if (c.status === "failed" && c.nextSyncAt) return c.nextSyncAt;
  return c.lastAnalyzedAt ? new Date(c.lastAnalyzedAt.getTime() + SYNC_MS) : null;
}

export async function dueCompetitors() {
  const all = await db.competitor.findMany({ select: { id: true, name: true, lastAnalyzedAt: true, nextSyncAt: true, status: true }, orderBy: { name: "asc" } });
  return all.filter((c) => isDue(c));
}

/* ---- Background run with progress ---- */

// The background job lives in this Node process, so a "running" row that this process did not start is an orphan
// (server restarted or crashed mid-run). Kept on globalThis so dev hot-reloads don't forget it.
const g = globalThis as unknown as { __competitorActiveRun?: string | null };
// On Vercel each request may run on a different instance and jobs can legitimately run up to the function limit, so wait longer.
const ORPHAN_GRACE_MS = process.env.VERCEL ? 6 * 60_000 : 60_000;

export async function currentRun() {
  const run = await db.competitorRun.findFirst({ orderBy: { startedAt: "desc" } });
  if (run?.status === "running" && run.id !== g.__competitorActiveRun && Date.now() - run.updatedAt.getTime() > ORPHAN_GRACE_MS) {
    return db.competitorRun.update({ where: { id: run.id }, data: { status: "failed", finishedAt: new Date(), currentName: null, errors: JSON.stringify(["Run was interrupted (server restarted). Start it again."]) } });
  }
  return run;
}

interface RunOpts {
  /** Re-run the cross-competitor whitespace synthesis afterwards (only if at least one competitor updated). */
  synthesize: boolean;
  /** Stop starting new competitors after this many ms (they stay due for the next sync). */
  budgetMs?: number;
}

async function executeRun(runId: string, ids: string[], opts: RunOpts) {
  const errors: string[] = [];
  const deadline = opts.budgetMs ? Date.now() + opts.budgetMs : Infinity;
  let updated = 0;
  let processed = 0;
  let cut = false;
  try {
    for (const [i, id] of ids.entries()) {
      if (Date.now() > deadline) {
        cut = true;
        errors.push(`Time budget reached; ${ids.length - i} competitor(s) remain due for the next sync`);
        break;
      }
      const c = await db.competitor.findUnique({ where: { id } });
      await db.competitorRun.update({ where: { id: runId }, data: { currentName: c?.name ?? id, done: i } });
      try {
        await analyzeCompetitor(id);
        updated++;
      } catch (e) {
        errors.push(`${c?.name ?? id}: ${(e as Error).message}`);
      }
      processed++;
    }
    if (opts.synthesize && updated > 0) {
      await db.competitorRun.update({ where: { id: runId }, data: { currentName: "Synthesizing market whitespace" } });
      try { await synthesizeWhitespace(); } catch (e) { errors.push(`whitespace synthesis: ${(e as Error).message}`); }
    }
    if (updated > 0 && !cut) await db.competitorSettings.upsert({ where: { id: "singleton" }, update: { lastFullSyncAt: new Date() }, create: { id: "singleton", lastFullSyncAt: new Date() } });
    await db.competitorRun.update({
      where: { id: runId },
      data: { status: updated === 0 ? "failed" : "completed", done: processed, currentName: null, errors: JSON.stringify(errors), finishedAt: new Date() },
    });
  } catch (e) {
    await db.competitorRun.update({ where: { id: runId }, data: { status: "failed", finishedAt: new Date(), currentName: null, errors: JSON.stringify([(e as Error).message]) } }).catch(() => {});
  } finally {
    if (g.__competitorActiveRun === runId) g.__competitorActiveRun = null;
  }
  return { updated, errors, cut };
}

async function beginRun(ids: string[]) {
  const active = await currentRun();
  if (active?.status === "running") throw new Error("An analysis run is already in progress");
  if (!ids.length) throw new Error("No competitors to analyze");
  const run = await db.competitorRun.create({ data: { total: ids.length } });
  g.__competitorActiveRun = run.id;
  return run;
}

/**
 * Starts a sequential, rate-limited analysis in the background and returns immediately; poll currentRun() for progress.
 * (Needs a long-lived Node server: `next dev` / `next start` / the CLI script. On serverless hosts use runInline via the cron endpoint.)
 */
export async function startRun(ids: string[], opts: RunOpts) {
  const run = await beginRun(ids);
  runInBackground(() => executeRun(run.id, ids, opts));
  return run;
}

/** Same run, but awaited (for cron/serverless invocations that must finish within a time budget). */
export async function runInline(ids: string[], opts: RunOpts) {
  const run = await beginRun(ids);
  return { runId: run.id, ...(await executeRun(run.id, ids, opts)) };
}

/**
 * The 5-day sync rule. Finds competitors never analyzed or last analyzed >= 5 days ago and refreshes them sequentially
 * (website + new reviews, merged without deleting verified evidence), then re-synthesizes whitespace if anything updated.
 *  - respects the Auto-Sync toggle unless `force` (the manual "Sync Due Now" button)
 *  - `inline` awaits the work within `budgetMs` (cron endpoints); otherwise it runs in the background
 */
export async function autoSyncIfDue(opts: { force?: boolean; inline?: boolean; budgetMs?: number; maxCompetitors?: number } = {}) {
  await ensureCompetitorSeed();
  const settings = await getSettings();
  await db.competitorSettings.update({ where: { id: "singleton" }, data: { lastCheckAt: new Date() } });
  if (!opts.force && !settings.autoSyncEnabled) return { started: false as const, reason: "Auto-sync is off", due: 0 };
  const due = await dueCompetitors();
  if (!due.length) return { started: false as const, reason: "Nothing is due", due: 0 };
  if ((await currentRun())?.status === "running") return { started: false as const, reason: "A run is already in progress", due: due.length };
  const all = due.map((d) => d.id);
  // Chunk mode: only the first N due competitors this call; the rest stay due (a failed one waits out its 1-day retry gate, so every call makes progress).
  const ids = opts.maxCompetitors ? all.slice(0, opts.maxCompetitors) : all;
  const remaining = all.length - ids.length;
  if (opts.inline) {
    // The cross-competitor whitespace synthesis runs once, on the call that handles the last due competitors.
    const r = await runInline(ids, { synthesize: remaining === 0, budgetMs: opts.budgetMs ?? 240_000 });
    return { started: true as const, inline: true as const, due: all.length, remaining, ...r };
  }
  const run = await startRun(ids, { synthesize: true });
  return { started: true as const, inline: false as const, due: ids.length, runId: run.id };
}

/* ------------------------------------------------------------------ */
/* Drafter integration                                                 */
/* ------------------------------------------------------------------ */

/** If a prospect's detected tools match a tracked competitor, return that competitor's Sortment wedge. */
export async function competitorForTools(tools: string[]): Promise<{ name: string; wedge: string } | null> {
  const comps = await db.competitor.findMany({ where: { sortmentWedge: { not: null }, ...(strictMode() ? { analysisSource: "gemini" } : {}) } });
  for (const tool of tools) {
    const t = tool.toLowerCase();
    if (t.length < 3 || t === "spreadsheets") continue;
    const hit = comps.find((c) => c.name.toLowerCase().includes(t) || c.domain.split(".")[0] === t);
    if (hit?.sortmentWedge) {
      // Defensive: the wedge is reused in outreach, so never let it name the competitor (brand words >= 4 chars).
      const words = hit.name.split(/[\s/]+/).filter((w) => w.length >= 4 && !/^(marketing|cloud|enterprise|grow|hub)$/i.test(w));
      const wedge = words.reduce((w, b) => w.replace(new RegExp(`\\b${b.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi"), "a single platform"), hit.sortmentWedge);
      return { name: hit.name, wedge };
    }
  }
  return null;
}
