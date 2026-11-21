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

export interface EventSyncResult {
  skipped?: string;
  synced: { vertical: string; label: string; found: number; saved: number; updated: number; dropped: Record<string, number> }[];
  remaining: number;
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
      "Reply with ONLY lines in exactly this form (one event per line, nothing else):\n" +
      "EVENT: <title> | TYPE: <flagship_conference|regional_seminar|pe_rollup_forum|meetup> | START: <YYYY-MM-DD> | END: <YYYY-MM-DD or -> | CITY: <city or -> | STATE: <2-letter state or -> | VIRTUAL: <yes|no> | ORGANIZER: <organizer> | URL: <the event's own web page address>\n" +
      "TYPE meanings: flagship_conference = large national conference or association summit; regional_seminar = regional or state seminar; pe_rollup_forum = private-equity or roll-up forum; meetup = small local meetup.",
    prompt:
      `Events between ${iso(now)} and ${iso(end)} in ${where} (in person or virtual) for ${v.label} firms and the people who run them: national conferences, association summits, private-equity roll-up forums, regional seminars and meetups.` +
      (k.discovery_keywords.length ? ` Related topics: ${k.discovery_keywords.slice(0, 6).join(", ")}.` : "") +
      ` Up to ${MAX_PER_INDUSTRY} events; only events that appear in the search results.`,
  });

  const competitors = await db.competitor.findMany({ select: { name: true, domain: true } });
  const raws = parseEventLines(answer.text).slice(0, MAX_PER_INDUSTRY);
  const dropped: Record<string, number> = {};
  const drop = (r: string) => { dropped[r] = (dropped[r] ?? 0) + 1; };
  let saved = 0, updated = 0;
  const personas = icp.target_poc_titles.slice(0, 4).join(", ");

  for (const e of raws) {
    // Cheap checks first; only fetch the page when the event could still be kept.
    const pre = rejectReason(e, answer, { title: e.title, text: e.title }, now);
    if (pre && pre !== "page does not mention the event") { drop(pre); continue; }
    const html = await fetchHtml(e.url, { ms: 12000, retries: 1 });
    const page: PageInfo | null = html ? (() => { const t = htmlToText(html); return { title: t.title, text: t.text }; })() : null;
    const why = rejectReason(e, answer, page, now);
    if (why) { drop(why); continue; }

    const comps = competitorsNamed(competitors, `${e.title} ${e.organizer} ${page!.title} ${page!.text}`);
    const key = dedupeKey(e.title, e.start);
    const data = {
      title: e.title, vertical: v.key, eventType: e.type, startDate: parseDay(e.start)!, endDate: e.end ? parseDay(e.end) : null,
      city: e.virtual ? "Virtual" : e.city, state: e.virtual ? "" : e.state, isVirtual: e.virtual, organizer: e.organizer || "Not stated",
      registrationUrl: e.url, sourceUrl: e.url, icpFitScore: fitScore(e, k, comps, page!.text), targetPersonas: personas,
      recommendedPlay: playFor(e.type, comps, v.label), competitorsPresent: JSON.stringify(comps), lastSyncedAt: now,
    };
    const existing = await db.industryEvent.findUnique({ where: { dedupeKey: key } });
    if (existing) { await db.industryEvent.update({ where: { id: existing.id }, data }); updated++; } // keeps the status you set
    else { await db.industryEvent.create({ data: { dedupeKey: key, ...data } }); saved++; }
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
  return { synced, remaining: due.length - todo.length };
}

export async function eventSyncInfo() {
  const states = await db.eventSyncState.findMany();
  const last = states.length ? new Date(Math.max(...states.map((s) => s.lastSyncedAt.getTime()))) : null;
  return { lastSyncedAt: last, notes: states.filter((s) => s.note).map((s) => ({ vertical: s.vertical, note: s.note })) };
}

export { parseJSON };
