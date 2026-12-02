import * as cheerio from "cheerio";
import { db } from "./db";
import { hasSerper, serperSearch } from "./serper";
import { countOpenRoles, detectTools, estimateLocations } from "./signals";
import { extractBrandName } from "./brand";
import { getIcp } from "./icp";
import { readCapped, safeFetch } from "./safe-fetch";

const USER_AGENTS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
  "Mozilla/5.0 (X11; Linux x86_64; rv:125.0) Gecko/20100101 Firefox/125.0",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36 Edg/123.0.0.0",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
];
let uaCursor = Math.floor(Math.random() * USER_AGENTS.length);
const nextUA = () => USER_AGENTS[uaCursor++ % USER_AGENTS.length]; // rotates on every request

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const randBetween = (min: number, max: number) => Math.floor(min + Math.random() * Math.max(0, max - min));

const PAGES: { kind: string; paths: string[] }[] = [
  { kind: "home", paths: ["/"] },
  { kind: "about", paths: ["/about", "/about-us", "/our-story", "/company"] },
  { kind: "locations", paths: ["/locations", "/offices", "/our-locations", "/service-areas"] },
  { kind: "careers", paths: ["/careers", "/jobs", "/join-us", "/work-with-us"] },
];
const NEWS_HOST_BLOCKLIST =
  /(google|yahoo|msn|bloomberg|reuters|wsj|forbes|prnewswire|businesswire|globenewswire|linkedin|facebook|accountingtoday|cpapracticeadvisor|law360|axios|cnbc|nytimes|apnews)/i;

/**
 * GET with rotating User-Agent and exponential backoff on transient failures
 * (429, 503, and network/timeouts). Honors Retry-After. Returns null on a definitive miss (404 etc.).
 */
export async function fetchHtml(url: string, opts: { ms?: number; retries?: number; headers?: Record<string, string> } = {}): Promise<string | null> {
  const { ms = 12000, retries = 3, headers = {} } = opts;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    let wait = 0;
    try {
      const r = await safeFetch(url, { headers: { "user-agent": nextUA(), accept: "text/html,*/*", ...headers }, signal: ctl.signal });
      if (r.ok) return await readCapped(r);
      if (r.status !== 429 && r.status !== 503) return null; // 404, 403, ...: not transient
      const ra = Number(r.headers.get("retry-after"));
      wait = ra > 0 ? Math.min(ra * 1000, 5000) : 0; // a hostile or busy site cannot park a worker for half a minute per retry
    } catch (e) {
      if (/^blocked:/.test((e as Error).message)) return null; // private/internal target: never retried, never fetched
      /* network error / timeout: treat as transient */
    } finally {
      clearTimeout(t);
    }
    if (attempt === retries) return null;
    const backoff = Math.min(1000 * 2 ** attempt, 16000) + randBetween(0, 500); // 1s, 2s, 4s ... + jitter
    await sleep(Math.max(wait, backoff));
  }
  return null;
}

export function normalizeDomain(input: string): string {
  return input.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").split(/[/?#]/)[0].toLowerCase();
}
const SECOND_LEVEL = new Set(["co.uk", "org.uk", "ac.uk", "com.au", "net.au", "org.au", "co.nz", "co.in", "co.za", "com.br", "com.mx", "co.jp", "com.sg", "com.hk"]);
/** Normalize a URL/host to its root domain: https://offices.acme.com/x -> acme.com (handles co.uk-style suffixes). */
export function rootDomain(input: string): string {
  const labels = normalizeDomain(input).split(".");
  if (labels.length <= 2) return labels.join(".");
  const last2 = labels.slice(-2).join(".");
  return labels.slice(SECOND_LEVEL.has(last2) ? -3 : -2).join(".");
}
export const isValidDomain = (d: string) => /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$/.test(d);

export function htmlToText(html: string): { text: string; title: string } {
  const $ = cheerio.load(html);
  $("script,style,noscript,svg,iframe").remove();
  const title = $("title").first().text().trim();
  const parts: string[] = [];
  $("h1,h2,h3,h4,p,li,address").each((_, el) => {
    const t = $(el).text().replace(/\s+/g, " ").trim();
    if (t.length > 2) parts.push(t);
  });
  return { text: parts.join("\n").slice(0, 12000), title };
}

/** A domain worth scanning as a prospect: a real company site, not news, a directory, government, a school or a nonprofit. */
export function isCandidateDomain(d: string): boolean {
  return isValidDomain(d) && !NEWS_HOST_BLOCKLIST.test(d) && !DIRECTORY_BLOCKLIST.test(d) && !/.(gov|edu|mil|org)$/i.test(d);
}

export interface NewsItem {
  title: string;
  link: string;
  pubDate: string;
  source: string;
}

const DIRECTORY_BLOCKLIST = /(wikipedia|yelp|reddit|youtube|quora|g2\.com|capterra|glassdoor|indeed|zoominfo|crunchbase|bbb\.org|clutch\.co|trustpilot|angi\.com|thumbtack|homeadvisor|medium\.com|pinterest|instagram|x\.com|twitter|tiktok|mapquest|yellowpages|privateequity|pitchbook|dealseam|investmentcouncil|prnewswire|linkedin|forbes|inc\.com)/i;

/** Company/vertical news: Serper (Google News) when SERPER_API_KEY is set, otherwise the keyless Google News RSS feed. */
export async function googleNews(query: string, limit = 6): Promise<NewsItem[]> {
  if (hasSerper()) {
    try {
      const r = await serperSearch(query, { type: "news", num: Math.min(Math.max(limit, 1), 10) });
      if (r.length) return r.slice(0, limit).map((x) => ({ title: x.title, link: x.link, pubDate: x.date ?? "", source: x.source ?? "" }));
    } catch { /* fall through to RSS */ }
  }
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
  const xml = await fetchHtml(url);
  if (!xml) return [];
  const $ = cheerio.load(xml, { xmlMode: true });
  const items: NewsItem[] = [];
  $("item").each((_, el) => {
    if (items.length >= limit) return;
    items.push({
      title: $(el).find("title").first().text(),
      link: $(el).find("link").first().text(),
      pubDate: $(el).find("pubDate").first().text(),
      source: $(el).find("source").attr("url") || "",
    });
  });
  return items;
}

/** Turn a vertical search query (e.g. "PE backed accounting firms US") into candidate company domains via news results. */
export async function discoverDomains(query: string, max = 5): Promise<string[]> {
  const out: string[] = [];
  if (hasSerper()) {
    // Google web results for the vertical query; keep company sites, drop news/directories/aggregators.
    try {
      const results = await serperSearch(query, { num: 20 });
      for (const r of results) {
        const d = rootDomain(r.link);
        if (d && isValidDomain(d) && !NEWS_HOST_BLOCKLIST.test(d) && !DIRECTORY_BLOCKLIST.test(d) && !out.includes(d)) out.push(d);
        if (out.length >= max) return out;
      }
    } catch { /* fall through to news RSS */ }
  }
  const items = await googleNews(query, 25);
  for (const it of items) {
    if (!it.source) continue;
    const d = normalizeDomain(it.source);
    if (d && !NEWS_HOST_BLOCKLIST.test(d) && !out.includes(d)) out.push(d);
    if (out.length >= max) break;
  }
  return out;
}

export interface ScrapeResult {
  domain: string;
  companyId: string | null;
  pages: number;
  news: number;
  ok: boolean;
  skipped?: boolean; // dedupe: already scraped, no requests made
}

export interface ScrapeOptions {
  /** [minMs, maxMs] randomized pause before every request after the first (polite crawling). */
  delayMs?: [number, number];
  /** Re-scrape even if snapshots already exist. */
  force?: boolean;
}

export async function scrapeDomain(rawDomain: string, opts: ScrapeOptions = {}): Promise<ScrapeResult> {
  const domain = normalizeDomain(rawDomain);

  // Strict dedupe BEFORE any network traffic.
  if (!opts.force) {
    const existing = await db.company.findUnique({ where: { domain }, include: { _count: { select: { snapshots: true } } } });
    if (existing && existing._count.snapshots > 0)
      return { domain, companyId: existing.id, pages: 0, news: 0, ok: true, skipped: true };
  }

  const base = `https://${domain}`;
  const snaps: { url: string; kind: string; text: string }[] = [];
  let name = domain;
  let requests = 0;
  const pause = async () => {
    if (requests++ > 0 && opts.delayMs) await sleep(randBetween(opts.delayMs[0], opts.delayMs[1]));
  };

  for (const group of PAGES) {
    for (const p of group.paths) {
      const url = base + p;
      await pause();
      const html = await fetchHtml(url);
      if (!html) {
        if (group.kind === "home") break; // homepage unreachable: don't hammer alternates
        continue;
      }
      const { text } = htmlToText(html);
      if (text.length < 80) continue;
      if (group.kind === "home") name = extractBrandName(html, domain).name; // JSON-LD > og:site_name > title segment matching the domain > domain stem
      snaps.push({ url, kind: group.kind, text });
      break; // first path that works for this page kind
    }
    if (group.kind === "home" && !snaps.length) break; // site unreachable: stop early
  }

  if (!snaps.length) return { domain, companyId: null, pages: 0, news: 0, ok: false };

  const label = name === domain ? domain.split(".")[0] : name;
  await pause();
  const news = await googleNews(`"${label}" (acquisition OR acquires OR expansion OR "new location" OR "private equity")`, 6);
  if (news.length) {
    snaps.push({
      url: `https://news.google.com/search?q=${encodeURIComponent(label)}`,
      kind: "news",
      text: news.map((n) => `${n.pubDate} - ${n.title} (${n.link})`).join("\n"),
    });
  }

  // ICP firmographics (revenue, headcount, HQ) and data-warehouse evidence come from search snippets, each stored with its own URL.
  if (hasSerper()) {
    const key = label.split(" ")[0].toLowerCase();
    const queries = [
      `"${label}" ${domain} annual revenue number of employees headquarters`,
      `"${label}" (Snowflake OR BigQuery OR Redshift OR Databricks OR "data warehouse") data engineer OR analytics jobs`,
    ];
    const seen = new Set<string>();
    for (const q of queries) {
      await pause();
      try {
        for (const r of (await serperSearch(q, { num: 8 })).slice(0, 6)) {
          const text = `${r.title}. ${r.snippet}`.replace(/\s+/g, " ").trim();
          if (seen.has(r.link) || !text.toLowerCase().includes(key)) continue; // must actually be about this company
          seen.add(r.link);
          snaps.push({ url: r.link, kind: "firmographic", text });
        }
      } catch { /* firmographics are best effort */ }
    }
  }

  const company = await db.company.upsert({ where: { domain }, update: {}, create: { name, domain } });
  const watched = (await getIcp()).criteria.legacy_tools_watched; // the ICP's watched tools, read live on every scrape
  for (const s of snaps) {
    await db.snapshot.create({
      data: {
        companyId: company.id,
        url: s.url,
        kind: s.kind,
        text: s.text,
        locationCount: estimateLocations(s.text),
        openRoles: s.kind === "careers" ? countOpenRoles(s.text) : null,
        tools: JSON.stringify(detectTools(s.text, watched)),
      },
    });
  }
  return { domain, companyId: company.id, pages: snaps.filter((s) => s.kind !== "news" && s.kind !== "firmographic").length, news: news.length, ok: true };
}
