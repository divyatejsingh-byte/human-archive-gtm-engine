import * as cheerio from "cheerio";
import { db, parseJSON } from "./db";
import { geminiGrounded, GroundedAnswer, hasGemini } from "./gemini";
import { getIcp, IcpCriteria } from "./icp";
import { fetchHtml, htmlToText, isValidDomain, rootDomain } from "./scraper";

/**
 * Events Calendar miner. For ONE ICP industry per call it asks Gemini (with Google Search grounding) for upcoming events, then keeps an
 * event only when ALL of these hold (nothing the model says is trusted on its own):
 *   1. Google marked the answer line as backed by search results
 *   2. the event's web address belongs to a site Google actually cited for this search
 *   3. that address loads, and the page mentions the event's name
 *   4. the date is real, in the future, and inside the window
 * Events are de-duplicated by normalized title + start date. Fit score, personas and recommended play are computed from the live ICP
 * (not written by the model); competitors are tagged only when a tracked competitor is named on the event's own page.
 */

export const EVENT_TYPES = ["flagship_conference", "regional_seminar", "pe_rollup_forum", "meetup"] as const;
export type EventType = (typeof EVENT_TYPES)[number];
export const EVENT_STATUSES = ["discovered", "shortlisted", "attending", "dismissed"] as const;
const WINDOW_DAYS = 190; // about 6 months
const MAX_PER_INDUSTRY = 12;
const DAY = 86_400_000;

export interface RawEvent { title: string; type: string; start: string; end: string; city: string; state: string; virtual: boolean; organizer: string; url: string; line: string }

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
const alnum = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** Parse `EVENT: .. | TYPE: .. | START: YYYY-MM-DD | ...` lines. Lines that don't parse are ignored. */
export function parseEventLines(text: string): RawEvent[] {
  const out: RawEvent[] = [];
  for (const line of text.split("\n")) {
    if (!/^\s*EVENT\s*:/i.test(line)) continue;
    const f = (k: string) => (line.match(new RegExp(`(?:^|\\|)\\s*${k}\\s*:\\s*([^|]*)`, "i"))?.[1] ?? "").trim();
    const url = (line.match(/URL\s*:\s*(https?:\/\/[^\s|]+)/i)?.[1] ?? "").replace(/[).,;]+$/, "");
    const dash = (s: string) => (/^[-–—]*$/.test(s) || /^(n\/a|none|unknown)$/i.test(s) ? "" : s);
    out.push({ title: f("EVENT"), type: f("TYPE").toLowerCase(), start: f("START"), end: dash(f("END")), city: dash(f("CITY")), state: dash(f("STATE")), virtual: /^(yes|true|virtual)/i.test(f("VIRTUAL")), organizer: dash(f("ORGANIZER")), url, line });
  }
  return out;
}

/** Google marked this answer line (or a piece of it) as backed by search results. */
export function lineBacked(a: GroundedAnswer, line: string): boolean {
  const L = norm(line);
  return a.supports.some((s) => { const t = norm(s.text); return t.length >= 8 && (L.includes(t) || t.includes(L)); });
}

const SKIP_WORDS = new Set(["annual", "conference", "summit", "forum", "meetup", "seminar", "event", "national", "regional", "the", "and", "for", "of", "2025", "2026", "2027", "virtual", "expo", "symposium", "webinar"]);
function titleTokens(title: string): string[] {
  return [...new Set(title.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !SKIP_WORDS.has(w)))];
}

const parseDay = (s: string): Date | null => {
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 ? d : null;
};

export interface PageInfo { title: string; text: string }

/** Pure checks 1, 2 and 4 plus the page-mentions-the-event check. Returns a reason when the event must be dropped. */
export function rejectReason(e: RawEvent, a: GroundedAnswer, page: PageInfo | null, today: Date): string | null {
  if (!e.title || e.title.length < 4) return "no title";
  if (!(EVENT_TYPES as readonly string[]).includes(e.type)) return "unknown event type";
  if (!a.sources.length) return "Google returned no sources";
  if (!lineBacked(a, e.line)) return "not backed by Google Search results";
  let host = "";
  try { host = rootDomain(new URL(e.url).hostname); } catch { return "no web address"; }
  const cited = new Set(a.sources.map((s) => rootDomain(s.title)).filter(isValidDomain));
  if (!host || !cited.has(host)) return "web address is not a site Google cited";
  if (isGenericEventUrl(e.url)) {
    if (!dedicatedEventSite(e.url, e.title)) return "generic events page, not a specific event";
    // An organizer's root homepage is accepted only if it really gives this event's date or schedule (the pre-check passes a stub page).
    if (page && page.text !== e.title && !pageShowsDate(page.text, e.start)) return "root page does not show the event date or schedule";
  }
  if (!e.virtual && (!e.city || !e.state)) return "in-person event without a city and state";
  const start = parseDay(e.start);
  if (!start) return "no valid start date";
  if (start.getTime() < Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())) return "already happened";
  if (start.getTime() > today.getTime() + WINDOW_DAYS * DAY) return "outside the 6-month window";
  const end = e.end ? parseDay(e.end) : null;
  if (e.end && (!end || end.getTime() < start.getTime())) return "invalid end date";
  if (!page) return "event page did not load";
  const hay = `${page.title}\n${page.text}`.toLowerCase();
  const toks = titleTokens(e.title);
  const hits = toks.filter((t) => hay.includes(t)).length;
  if (toks.length && hits < Math.max(1, Math.ceil(toks.length / 2))) return "page does not mention the event";
  return null;
}

/** Tracked competitors named on the event page (brand words from each name and domain). */
export function competitorsNamed(competitors: { name: string; domain: string }[], hay: string): string[] {
  const out: string[] = [];
  for (const c of competitors) {
    const brands = new Set<string>();
    for (const part of c.name.split("/")) { const w = part.trim().split(/\s+/)[0]; if (w && w.length >= 4) brands.add(w.toLowerCase()); }
    const stem = c.domain.split(".")[0].toLowerCase();
    if (stem.length >= 4) brands.add(stem);
    if ([...brands].some((b) => new RegExp(`(^|[^a-z0-9])${b.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`, "i").test(hay))) out.push(c.name);
  }
  return out;
}

const TYPE_POINTS: Record<EventType, number> = { flagship_conference: 20, pe_rollup_forum: 20, regional_seminar: 12, meetup: 6 };

/** 0-100 from the live ICP: type, geography, keyword overlap, competitor presence. */
export function fitScore(e: Pick<RawEvent, "title" | "organizer" | "type" | "state" | "virtual">, k: IcpCriteria, competitors: string[], pageText: string): number {
  let s = 35 + (TYPE_POINTS[e.type as EventType] ?? 0);
  const hay = `${e.title} ${e.organizer} ${pageText.slice(0, 6000)}`.toLowerCase();
  s += Math.min(15, k.discovery_keywords.filter((w) => hay.includes(w.toLowerCase())).length * 5);
  if (!e.virtual && e.state) s += 10;
  if (competitors.length) s += 10;
  if (/(owner|partner|managing|marketing|growth|operating)/.test(hay)) s += 10;
  return Math.max(0, Math.min(100, s));
}

export function playFor(type: string, competitors: string[], vertical: string): string {
  const base: Record<string, string> = {
    flagship_conference: "Pre-event outbound to speakers and exhibitors; book 1:1 meetings",
    pe_rollup_forum: "Target operating partners and their portfolio firms before the forum",
    regional_seminar: "Send a founder for 1:1 meetings with local firms",
    meetup: "Attend, then follow up with every firm you meet",
  };
  const p = base[type] ?? "Pre-event outbound to attendees";
  return competitors.length ? `${p}. ${competitors.join(", ")} named on the event page: lead with what they miss for lean ${vertical} teams` : p;
}

export const dedupeKey = (title: string, start: string) => `${alnum(title)}|${start}`;

/* ---------------- fuzzy duplicates ---------------- */

const GENERIC_TITLE = new Set(["conference", "summit", "webinar", "update", "forum", "aicpa", "annual", "the", "and", "of", "for", "a", "an", "in", "on", "at", "to"]);
const stem = (w: string) => (w.length > 5 && w.endsWith("ing") ? w.slice(0, -3) : w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w);

/** Distinctive words of a title: years, punctuation and generic words removed, light stemming (audit = auditing). */
export function titleSet(title: string): Set<string> {
  return new Set(
    title.toLowerCase().replace(/\b(19|20)\d{2}\b/g, " ").replace(/[^a-z0-9]+/g, " ").split(" ").filter((w) => w && !GENERIC_TITLE.has(w)).map(stem),
  );
}
export function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const x of a) if (b.has(x)) shared++;
  return shared / (a.size + b.size - shared);
}
const hostOf = (url: string) => { try { return rootDomain(new URL(url).hostname); } catch { return ""; } };

export interface EvLike { title: string; startDate: Date; registrationUrl: string }

/**
 * Same event? Start dates within 2 days AND either title word overlap (Jaccard) >= 0.65, or the same website and one title's distinctive
 * words are all contained in the other's (at least 2 shared), which catches "EBP Audit Update" vs "AICPA EBP Accounting, Auditing and Regulatory Update".
 */
export function isDuplicate(a: EvLike, b: EvLike): boolean {
  if (Math.abs(a.startDate.getTime() - b.startDate.getTime()) > 2 * DAY) return false;
  const A = titleSet(a.title), B = titleSet(b.title);
  if (jaccard(A, B) >= 0.65) return true;
  const shared = [...A].filter((x) => B.has(x)).length;
  return shared >= 2 && shared === Math.min(A.size, B.size) && !!hostOf(a.registrationUrl) && hostOf(a.registrationUrl) === hostOf(b.registrationUrl);
}

/* ---------------- event-specific URLs ---------------- */

const GENERIC_PATHS = new Set(["", "events", "event", "conferences", "conference", "calendar", "webinars", "webinar", "seminars", "upcoming-events", "events-calendar", "index.html", "home"]);

/** A catalog or home page: the path is empty or just a listing word, and there is no query string to point at one event. */
export function isGenericEventUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.search.length > 1) return false;
    const segs = u.pathname.toLowerCase().split("/").filter(Boolean);
    return segs.length === 0 || (segs.length === 1 && GENERIC_PATHS.has(segs[0]));
  } catch { return true; }
}

/** The root of a domain made for this one event (corptaxconnect.com for "Corptax CONNECT"): its host holds a distinctive word of the title. */
export function dedicatedEventSite(url: string, title: string): boolean {
  let host = "";
  try { host = new URL(url).hostname.toLowerCase().replace(/[^a-z0-9.]/g, ""); } catch { return false; }
  const label = host.split(".").slice(0, -1).join("").replace(/^www/, "");
  return [...titleSet(title)].some((w) => w.length >= 5 && label.includes(w));
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/**
 * Does this page actually give the event's date or schedule? True when the start day appears as "Month D", "D Month", an ISO date or a
 * numeric date, AND the page also shows the year or schedule words (agenda, schedule, program, register, exhibit).
 */
export function pageShowsDate(text: string, startISO: string): boolean {
  const m = startISO.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const [year, mo, da] = [m[1], +m[2], +m[3]];
  const full = MONTHS[mo - 1];
  const mon = `(?:${full}|${full.slice(0, 3)}\\.?)`;
  const day = `0?${da}(?:st|nd|rd|th)?`;
  const t = text.toLowerCase();
  const dateRe = new RegExp(`${mon}\\s+${day}\\b|\\b${day}\\s+(?:of\\s+)?${mon}\\b|${startISO}|\\b0?${mo}/0?${da}/(?:${year}|${year.slice(2)})\\b`);
  return dateRe.test(t) && (t.includes(year) || /(agenda|schedule|program|register|registration|exhibit)/.test(t));
}

/** On a catalog page, the link that points at this event's own page (same site, specific path, words from the title). */
export function deeperLink(html: string, baseUrl: string, title: string): string | null {
  const need = [...titleSet(title)];
  if (!need.length) return null;
  const $ = cheerio.load(html);
  const baseHost = hostOf(baseUrl);
  let best: { url: string; score: number } | null = null;
  $("a[href]").each((_, el) => {
    let u: URL;
    try { u = new URL($(el).attr("href") ?? "", baseUrl); } catch { return; }
    if (!/^https?:$/.test(u.protocol) || hostOf(u.href) !== baseHost || isGenericEventUrl(u.href)) return;
    const hay = `${$(el).text()} ${decodeURIComponent(u.pathname)} ${u.search}`.toLowerCase().replace(/[^a-z0-9]+/g, " ");
    const hits = need.filter((w) => hay.includes(w)).length;
    if (hits >= Math.max(1, Math.ceil(need.length / 2)) && (!best || hits > best.score || (hits === best.score && u.href.length > best.url.length))) best = { url: u.href.split("#")[0], score: hits };
  });
  return (best as { url: string } | null)?.url ?? null;
}

/* ---------------- richer record wins ---------------- */

interface Rich { title: string; endDate: Date | null; city: string; state: string; isVirtual: boolean; organizer: string; registrationUrl: string; icpFitScore: number }
const richness = (r: Rich) =>
  (isGenericEventUrl(r.registrationUrl) ? 0 : 3) + (r.endDate ? 1 : 0) + (r.city && r.state ? 2 : 0) + (r.organizer && r.organizer !== "Not stated" ? 1 : 0) + (r.isVirtual ? 0 : 2) + Math.min(1, r.title.length / 80);

/** Keep the richer record's fields and fill any gaps from the other one. Status is never touched here. */
export function mergeFields<T extends Rich>(a: T, b: T): T {
  const [rich, poor] = richness(b) > richness(a) ? [b, a] : [a, b];
  return {
    ...rich,
    endDate: rich.endDate ?? poor.endDate,
    city: rich.city || poor.city,
    state: rich.state || poor.state,
    organizer: rich.organizer && rich.organizer !== "Not stated" ? rich.organizer : poor.organizer,
    icpFitScore: Math.max(a.icpFitScore, b.icpFitScore),
  };
}
const STATUS_RANK: Record<string, number> = { attending: 3, shortlisted: 2, dismissed: 1, discovered: 0 };
const betterStatus = (a: string, b: string) => ((STATUS_RANK[a] ?? 0) >= (STATUS_RANK[b] ?? 0) ? a : b);

/**
 * Housekeeping before every sync, so earlier weaker results get cleaned up too:
 *  - events nobody has touched (status "discovered") whose address is a generic catalog page, or in-person events with no city and state, are removed
 *  - duplicates are folded into the richer record, keeping the strongest status you set (shortlisted/attending are never removed)
 */
export async function tidyEvents(): Promise<{ removed: number; merged: number }> {
  let removed = 0, merged = 0;
  const all = await db.industryEvent.findMany({ orderBy: { startDate: "asc" } });
  const gone = new Set<string>();
  for (const e of all) {
    const weak = (isGenericEventUrl(e.registrationUrl) && !dedicatedEventSite(e.registrationUrl, e.title)) || (!e.isVirtual && (!e.city || !e.state));
    if (weak && e.status === "discovered") { await db.industryEvent.delete({ where: { id: e.id } }); gone.add(e.id); removed++; }
  }
  // Untouched events whose link is a dedicated site's root page: keep only if that page really shows the date or schedule.
  const roots = all.filter((e) => !gone.has(e.id) && e.status === "discovered" && isGenericEventUrl(e.registrationUrl)).slice(0, 8);
  for (let i = 0; i < roots.length; i += 4) {
    await Promise.all(roots.slice(i, i + 4).map(async (e) => {
      const html = await fetchHtml(e.registrationUrl, { ms: 10000, retries: 0 });
      if (!html) return; // cannot tell: keep it
      if (!pageShowsDate(htmlToText(html).text, e.startDate.toISOString().slice(0, 10))) { await db.industryEvent.delete({ where: { id: e.id } }); gone.add(e.id); removed++; }
    }));
  }
  const rest = all.filter((e) => !gone.has(e.id));
  for (let i = 0; i < rest.length; i++) {
    if (gone.has(rest[i].id)) continue;
    for (let j = i + 1; j < rest.length; j++) {
      if (gone.has(rest[j].id) || rest[j].startDate.getTime() - rest[i].startDate.getTime() > 2 * DAY) continue;
      if (!isDuplicate(rest[i], rest[j])) continue;
      const keep = richness(rest[j]) > richness(rest[i]) ? rest[j] : rest[i];
      const drop = keep === rest[i] ? rest[j] : rest[i];
      const m = mergeFields(keep, drop);
      await db.industryEvent.update({ where: { id: keep.id }, data: { title: m.title, endDate: m.endDate, city: m.city, state: m.state, organizer: m.organizer, icpFitScore: m.icpFitScore, status: betterStatus(keep.status, drop.status) } });
      await db.industryEvent.delete({ where: { id: drop.id } });
      gone.add(drop.id);
      Object.assign(keep, { ...m, status: betterStatus(keep.status, drop.status) });
      merged++;
      if (drop === rest[i]) break; // rest[i] is gone; continue with the next i
    }
  }
  return { removed, merged };
}

export interface EventSyncResult {
  skipped?: string;
  synced: { vertical: string; label: string; found: number; saved: number; updated: number; dropped: Record<string, number> }[];
  remaining: number;
  tidied?: { removed: number; merged: number };
}

export async function dueIndustries(since: Date) {
  const icp = await getIcp();
  const verticals = icp.target_verticals.filter((v) => v.key !== "other");
  const states = await db.eventSyncState.findMany();
  const last = new Map(states.map((s) => [s.vertical, s.lastSyncedAt.getTime()]));
  return verticals
    .filter((v) => !last.has(v.key) || last.get(v.key)! < since.getTime())
    .sort((a, b) => (last.get(a.key) ?? 0) - (last.get(b.key) ?? 0))
    .map((v) => ({ key: v.key, label: v.label }));
}

async function syncIndustry(v: { key: string; label: string }, icp: Awaited<ReturnType<typeof getIcp>>, now: Date) {
  const k = icp.criteria;
  const end = new Date(now.getTime() + WINDOW_DAYS * DAY);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const where = k.target_geographies.map((g) => (g === "US" ? "the United States" : g)).join(" or ");
  const answer = await geminiGrounded({
    system:
      "You have Google Search. Find REAL upcoming events and answer using only what search results show; never invent an event, date or address.\n" +
      "PRIORITY: in-person events with a physical city and state: annual conferences, summits, trade shows, and regional private-equity or association forums. Virtual-only webinars are low priority: at most 20% of your list (for example 2 of 12), and only if there are not enough in-person events.\n" +
      "URL RULE: URL must be the event's OWN page (its landing, registration or exhibitor page), never an organization's home page or a generic events listing such as /events or /calendar. If an event has no page of its own, leave that event out.\n" +
      "Reply with ONLY lines in exactly this form (one event per line, nothing else):\n" +
      "EVENT: <title> | TYPE: <flagship_conference|regional_seminar|pe_rollup_forum|meetup> | START: <YYYY-MM-DD> | END: <YYYY-MM-DD or -> | CITY: <city or -> | STATE: <2-letter state or -> | VIRTUAL: <yes|no> | ORGANIZER: <organizer> | URL: <the event's own page>\n" +
      "TYPE meanings: flagship_conference = large national conference, annual summit or trade show; regional_seminar = regional or state seminar; pe_rollup_forum = private-equity, roll-up or association forum; meetup = small local meetup. List each event once.",
    prompt:
      `Events between ${iso(now)} and ${iso(end)} in ${where} for ${v.label} firms and the people who run them. Prioritize in-person conferences, annual summits, trade shows and regional PE or association forums (each with a physical city and state); include virtual-only webinars only sparingly (at most 20%).` +
      (k.discovery_keywords.length ? ` Related topics: ${k.discovery_keywords.slice(0, 6).join(", ")}.` : "") +
      ` Up to ${MAX_PER_INDUSTRY} events; only events that appear in the search results.`,
  });

  const competitors = await db.competitor.findMany({ select: { name: true, domain: true } });
  const raws = parseEventLines(answer.text).slice(0, MAX_PER_INDUSTRY);
  const dropped: Record<string, number> = {};
  const drop = (r: string) => { dropped[r] = (dropped[r] ?? 0) + 1; };
  const personas = icp.target_poc_titles.slice(0, 4).join(", ");

  type Data = {
    title: string; vertical: string; eventType: string; startDate: Date; endDate: Date | null; city: string; state: string; isVirtual: boolean; organizer: string;
    registrationUrl: string; sourceUrl: string; icpFitScore: number; targetPersonas: string; recommendedPlay: string; competitorsPresent: string; lastSyncedAt: Date;
  };
  const kept: Data[] = [];

  for (const e of raws) {
    // Prefer the event's own page: a catalog or home page is swapped for the link to this event on that site, or the event is dropped.
    if (isGenericEventUrl(e.url) && !dedicatedEventSite(e.url, e.title)) {
      const h0 = await fetchHtml(e.url, { ms: 12000, retries: 1 });
      const deeper = h0 ? deeperLink(h0, e.url, e.title) : null;
      if (!deeper) { drop("generic events page, not a specific event"); continue; }
      e.url = deeper;
    }
    // Cheap checks first; only fetch the page when the event could still be kept.
    const pre = rejectReason(e, answer, { title: e.title, text: e.title }, now);
    if (pre && pre !== "page does not mention the event" && pre !== "root page does not show the event date or schedule") { drop(pre); continue; }
    const html = await fetchHtml(e.url, { ms: 12000, retries: 1 });
    const page: PageInfo | null = html ? (() => { const t = htmlToText(html); return { title: t.title, text: t.text }; })() : null;
    const why = rejectReason(e, answer, page, now);
    if (why) { drop(why); continue; }

    const comps = competitorsNamed(competitors, `${e.title} ${e.organizer} ${page!.title} ${page!.text}`);
    kept.push({
      title: e.title, vertical: v.key, eventType: e.type, startDate: parseDay(e.start)!, endDate: e.end ? parseDay(e.end) : null,
      city: e.virtual ? "Virtual" : e.city, state: e.virtual ? "" : e.state, isVirtual: e.virtual, organizer: e.organizer || "Not stated",
      registrationUrl: e.url, sourceUrl: e.url, icpFitScore: fitScore(e, k, comps, page!.text), targetPersonas: personas,
      recommendedPlay: playFor(e.type, comps, v.label), competitorsPresent: JSON.stringify(comps), lastSyncedAt: now,
    });
  }

  // Virtual-only events may be at most 20% of what is saved: with p in-person events, at most floor(p / 4) virtual ones (best fit first).
  const virtualOk = new Set(kept.filter((d) => d.isVirtual).sort((a, b) => b.icpFitScore - a.icpFitScore).slice(0, Math.floor(kept.filter((d) => !d.isVirtual).length / 4)));
  const toSave = kept.filter((d) => !d.isVirtual || virtualOk.has(d));
  for (let i = 0; i < kept.length - toSave.length; i++) drop("virtual event over the 20% cap");

  let saved = 0, updated = 0;
  for (const data of toSave) {
    const t = data.startDate.getTime();
    const near = await db.industryEvent.findMany({ where: { startDate: { gte: new Date(t - 2 * DAY), lte: new Date(t + 2 * DAY) } } });
    const key = dedupeKey(data.title, data.startDate.toISOString().slice(0, 10));
    const dup = near.find((x) => x.dedupeKey === key || isDuplicate(x, data));
    if (!dup) { await db.industryEvent.create({ data: { dedupeKey: key, ...data } }); saved++; continue; }
    // Same event found again: keep the richer record's fields, fill gaps from the other, never touch the status you set.
    const m = mergeFields(dup, data);
    const newRicher = richness(data) > richness(dup);
    await db.industryEvent.update({
      where: { id: dup.id },
      data: {
        title: m.title, endDate: m.endDate, city: m.city, state: m.state, isVirtual: m.isVirtual, organizer: m.organizer, registrationUrl: m.registrationUrl, sourceUrl: m.registrationUrl,
        icpFitScore: m.icpFitScore, lastSyncedAt: now,
        ...(newRicher ? { eventType: data.eventType, recommendedPlay: data.recommendedPlay, targetPersonas: data.targetPersonas, competitorsPresent: data.competitorsPresent } : {}),
      },
    });
    updated++;
  }
  await db.eventSyncState.upsert({
    where: { vertical: v.key },
    update: { lastSyncedAt: now, found: raws.length, saved, note: raws.length ? null : "Google found no events to list" },
    create: { vertical: v.key, lastSyncedAt: now, found: raws.length, saved, note: raws.length ? null : "Google found no events to list" },
  });
  return { vertical: v.key, label: v.label, found: raws.length, saved, updated, dropped };
}

/** Sync the industries not searched since `since`, at most `maxIndustries` per call (1 in chunk mode, so each call stays short). */
export async function syncEvents(opts: { since: Date; maxIndustries?: number; now?: Date }): Promise<EventSyncResult> {
  if (!hasGemini()) return { skipped: "GEMINI_API_KEY is not set, so events cannot be searched.", synced: [], remaining: 0 };
  const now = opts.now ?? new Date();
  const icp = await getIcp();
  const tidied = await tidyEvents(); // clean up weak or duplicate events found earlier, before adding new ones
  const due = await dueIndustries(opts.since);
  const todo = due.slice(0, opts.maxIndustries ?? due.length);
  const synced: EventSyncResult["synced"] = [];
  for (const v of todo) {
    try { synced.push(await syncIndustry(v, icp, now)); }
    catch (e) {
      // Mark it tried so a failing industry cannot block the others; it comes up again next week or on the next manual sync.
      await db.eventSyncState.upsert({ where: { vertical: v.key }, update: { lastSyncedAt: now, note: (e as Error).message.slice(0, 200) }, create: { vertical: v.key, lastSyncedAt: now, note: (e as Error).message.slice(0, 200) } });
      synced.push({ vertical: v.key, label: v.label, found: 0, saved: 0, updated: 0, dropped: { [`search failed: ${(e as Error).message.slice(0, 80)}`]: 1 } });
    }
  }
  return { synced, remaining: due.length - todo.length, tidied };
}

export async function eventSyncInfo() {
  const states = await db.eventSyncState.findMany();
  const last = states.length ? new Date(Math.max(...states.map((s) => s.lastSyncedAt.getTime()))) : null;
  return { lastSyncedAt: last, notes: states.filter((s) => s.note).map((s) => ({ vertical: s.vertical, note: s.note })) };
}

export { parseJSON };
