/**
 * Event priority (P1 / P2 / P3). Pure functions only: no database, no network, safe to import from the browser.
 *
 * Rules (geography + ICP fit):
 *  P1  in-person, in the United States, not over yet, and a strong fit (score >= 75, or a flagship conference with score >= 65),
 *      and either starting within 120 days or held in a state where the pipeline is concentrated (ctx.hotStates).
 *  P2  in-person in the United States with a middling fit (score 50 to 74), or P1-quality but further out than 120 days.
 *  P3  virtual, outside the United States (or location not clearly in the US), a weak fit (score < 50), or already over.
 */

export const SOON_DAYS = 120;
const DAY = 86_400_000;

export type Priority = "P1" | "P2" | "P3";

export interface PriorityEvent {
  title?: string;
  eventType: string;
  startDate: string;
  endDate?: string | null;
  city: string;
  state: string;
  isVirtual: boolean;
  icpFitScore: number;
  targetPersonas?: string;
  recommendedPlay?: string;
  competitorsPresent?: string[];
}

export interface PriorityCtx {
  now?: Date;
  /** Upper-case two-letter US state codes where the user's pipeline companies are concentrated (optional). */
  hotStates?: string[];
}

export interface Recommendation<E extends PriorityEvent = PriorityEvent> { event: E; priority: Priority; why: string }

const US_STATES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "District of Columbia",
  FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana",
  ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska",
  NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio",
  OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas",
  UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};
const NAME_TO_CODE = new Map(Object.entries(US_STATES).map(([c, n]) => [n.toLowerCase(), c]));

/** Two-letter US state code for a free-text state ("TX", "Texas", "Washington, D.C."), or null when it is not clearly a US state. */
export function usStateCode(state: string): string | null {
  const raw = (state ?? "").trim();
  if (!raw) return null;
  const up = raw.replace(/\./g, "").toUpperCase();
  if (US_STATES[up]) return up;
  const low = raw.replace(/\./g, "").toLowerCase();
  if (low === "washington dc" || low === "washington, dc") return "DC";
  return NAME_TO_CODE.get(low) ?? null;
}

const isFlagship = (e: PriorityEvent) => e.eventType === "flagship_conference";
const time = (s: string) => new Date(s).getTime();

/** True once the last day of the event has passed. */
export function isOver(e: PriorityEvent, now: Date): boolean {
  return time(e.endDate ?? e.startDate) + DAY <= now.getTime();
}

/** Days from now until the event starts (0 while it is running, -1 once it is over). */
export function daysUntil(e: PriorityEvent, now: Date): number {
  if (isOver(e, now)) return -1;
  return Math.max(0, Math.ceil((time(e.startDate) - now.getTime()) / DAY));
}

export function priorityOf(e: PriorityEvent, ctx: PriorityCtx = {}): Priority {
  const now = ctx.now ?? new Date();
  if (e.isVirtual) return "P3";
  const code = usStateCode(e.state);
  if (!code) return "P3"; // outside the US, or no clear US location
  if (isOver(e, now)) return "P3";
  const score = e.icpFitScore;
  if (score < 50) return "P3";
  const strong = score >= 75 || (isFlagship(e) && score >= 65);
  if (!strong) return "P2";
  const soon = daysUntil(e, now) <= SOON_DAYS;
  const hot = (ctx.hotStates ?? []).map((s) => s.toUpperCase()).includes(code);
  return soon || hot ? "P1" : "P2";
}

const TYPE_WORDS: Record<string, string> = { flagship_conference: "flagship conference", regional_seminar: "regional seminar", pe_rollup_forum: "PE roll-up forum", meetup: "meetup", cle: "CLE session", webinar: "webinar" };
const fmtDay = (s: string) => new Date(s).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

/** One plain sentence built only from fields the event really has. */
export function whyLine(e: PriorityEvent, ctx: PriorityCtx = {}): string {
  const now = ctx.now ?? new Date();
  const place = e.isVirtual ? "online" : [e.city, e.state].filter(Boolean).join(", ");
  const kind = TYPE_WORDS[e.eventType] ?? e.eventType.replace(/_/g, " ");
  const d = daysUntil(e, now);
  const parts: string[] = [];
  parts.push(`${kind.charAt(0).toUpperCase()}${kind.slice(1)}${place ? ` ${e.isVirtual ? "" : "in "}${place}` : ""}${d >= 0 ? (d === 0 ? ", on now" : `, ${d} day${d === 1 ? "" : "s"} away`) : `, on ${fmtDay(e.startDate)}`}`);
  parts.push(`fit score ${e.icpFitScore} of 100`);
  const personas = (e.targetPersonas ?? "").trim();
  if (personas) parts.push(`aimed at ${clip(personas, 70)}`);
  const comps = (e.competitorsPresent ?? []).filter(Boolean);
  if (comps.length) parts.push(`${list(comps.slice(0, 3))} ${comps.length === 1 ? "is" : "are"} also listed`);
  const play = (e.recommendedPlay ?? "").trim().replace(/\.+$/, "");
  if (play) parts.push(`suggested play: ${clip(play, 90)}`);
  return parts.join("; ") + ".";
}

const RANK: Record<Priority, number> = { P1: 0, P2: 1, P3: 2 };

/** Ranked: P1 first, then higher score, then soonest start. Dismissed, finished and P3 events are never recommended. */
export function topRecommended<E extends PriorityEvent & { status?: string }>(events: E[], n = 3, ctx: PriorityCtx = {}): Recommendation<E>[] {
  return events
    .filter((e) => e.status !== "dismissed")
    .map((event) => ({ event, priority: priorityOf(event, ctx) }))
    .filter((r) => r.priority !== "P3")
    .sort((a, b) => RANK[a.priority] - RANK[b.priority] || b.event.icpFitScore - a.event.icpFitScore || time(a.event.startDate) - time(b.event.startDate))
    .slice(0, n)
    .map((r) => ({ ...r, why: whyLine(r.event, ctx) }));
}

/* ---------- Demo records (lib/demo/legal-events.json) ---------- */

export interface DemoEventRecord {
  title: string; organizer: string; city: string; state: string; isVirtual: boolean; startDate: string; endDate?: string | null; eventType: string;
  registrationUrl: string; sourceUrl: string; targetPersonas: string[] | string; evidence?: { quote: string; url: string };
}

const PERSONA_RE = /legal ops|legal operations|marketing|business development|client development|growth|\bcmo\b|\bbd\b|intake/i;

/** Deterministic fit score: flagship in-person 80-90, regional in-person 65-75, CLE 55-60, webinar (virtual) 40. */
export function demoFitScore(eventType: string, personas: string[] | string, isVirtual: boolean): number {
  const list = Array.isArray(personas) ? personas : String(personas ?? "").split(/[,;]/);
  const matches = list.filter((p) => PERSONA_RE.test(p)).length;
  const t = eventType.toLowerCase();
  if (isVirtual || t === "webinar") return 40;
  if (t === "cle" || t.includes("cle") || t.includes("continuing")) return 55 + (matches > 0 ? 5 : 0);
  if (t.includes("flagship")) return 80 + Math.min(10, 5 * matches);
  return 65 + Math.min(10, 5 * matches); // regional seminar, roll-up forum, meetup, anything else in person
}

/* ---------- Friendly labels (plain wording for the screen; the P1/P2/P3 logic above is unchanged) ---------- */

export const PRIORITY_LABEL: Record<Priority, string> = { P1: "P1 Top Priority", P2: "P2 Regional Match", P3: "P3 Worth a Look" };
export const PRIORITY_SHORT: Record<Priority, string> = { P1: "Top priority", P2: "Regional match", P3: "Worth a look" };
export const PRIORITY_HELP: Record<Priority, string> = {
  P1: "Go: an in-person US event that matches your ideal customers and is soon or where your pipeline is.",
  P2: "Consider: in-person in the US, but a weaker match or further away.",
  P3: "Worth a look: online, outside the US, or a weaker match.",
};

export function priorityLabel(p: Priority): string { return PRIORITY_LABEL[p]; }
export function priorityShort(p: Priority): string { return PRIORITY_SHORT[p]; }

/** One warm, plain sentence on why an event fits (no scores or jargon). */
export function friendlyWhy(e: PriorityEvent, ctx: PriorityCtx = {}): string {
  const now = ctx.now ?? new Date();
  const kind = TYPE_WORDS[e.eventType] ?? e.eventType.replace(/_/g, " ");
  const d = daysUntil(e, now);
  const place = e.isVirtual ? "online" : [e.city, e.state].filter(Boolean).join(", ");
  const personas = (e.targetPersonas ?? "").trim();
  const when = d < 0 ? "" : d === 0 ? ", happening now" : d <= 60 ? `, only ${d} day${d === 1 ? "" : "s"} away` : "";
  const lead = `${e.isVirtual ? "Online " : "In-person "}${kind}${place && !e.isVirtual ? ` in ${place}` : ""}${when}`;
  const strong = e.icpFitScore >= 75 ? "a strong match for your ideal customers" : e.icpFitScore >= 50 ? "a decent match for your ideal customers" : "a lighter match for your ideal customers";
  const who = personas ? `, with ${clip(personas, 60)} in the room` : "";
  return `${lead}: ${strong}${who}.`;
}
