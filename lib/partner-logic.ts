import { parseEmployees } from "./signals";

/**
 * Channel Partner logic with no network or database, so every rule can be tested.
 * Everything is read from the agency's OWN pages (nothing is guessed): the score is a sum of four evidence-based criteria.
 */

export const PARTNER_TYPES = ["vertical_marketing_agency", "revops_martech_consultancy", "warehouse_data_partner", "fractional_cmo_firm"] as const;
export type PartnerType = (typeof PARTNER_TYPES)[number];
export const PARTNER_TYPE_LABEL: Record<PartnerType, string> = {
  vertical_marketing_agency: "Vertical agency",
  revops_martech_consultancy: "RevOps / MarTech",
  warehouse_data_partner: "Data warehouse partner",
  fractional_cmo_firm: "Fractional CMO",
};
export const PARTNER_STATUSES = ["discovered", "qualified", "approved_to_send", "contacted", "partner_active", "rejected"] as const;
export const QUALIFY_SCORE = 60;
/** Who to contact at an agency, in priority order (passed to Hunter, used to rank). */
export const PARTNER_TITLES = ["Managing Partner", "Founder", "CEO", "VP of Partnerships", "Head of Strategy", "Managing Director"];

export interface Page { kind: string; url: string; text: string }
export interface Vert { key: string; label: string }
export interface Crit { id: string; name: string; points: number; max: number; reason: string }

const WAREHOUSES: [string, RegExp][] = [
  ["Snowflake", /\bsnowflake\b/i], ["BigQuery", /\bbig ?query\b/i], ["Databricks", /\bdatabricks\b/i], ["Redshift", /\bredshift\b/i],
];
const CRMS: [string, RegExp][] = [
  ["HubSpot", /\bhubspot\b/i], ["Salesforce", /\bsalesforce\b/i], ["Clio", /\bclio\b/i], ["Karbon", /\bkarbon\b/i],
];
export const WAREHOUSE_NAMES = WAREHOUSES.map(([n]) => n);

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Warehouse and CRM ecosystems named on the agency's own pages, plus any extra tools the ICP watches. */
export function detectEcosystems(text: string, extra: string[] = []): string[] {
  const found = new Set<string>();
  for (const [n, re] of [...WAREHOUSES, ...CRMS]) if (re.test(text)) found.add(n);
  for (const t of extra) {
    const name = t.trim();
    if (name && !found.has(name) && new RegExp(`(^|[^a-z0-9])${esc(name)}([^a-z0-9]|$)`, "i").test(text)) found.add(name);
  }
  return [...found];
}

const VERT_TERMS: Record<string, string[]> = {
  accounting: ["accounting", "accountant", "cpa", "cpas", "bookkeeping", "cpa firm"],
  taxation: ["tax", "taxation", "tax advisory", "tax preparation"],
  legal: ["law firm", "law firms", "legal", "attorney", "attorneys", "lawyer", "lawyers"],
  compliance: ["compliance", "regulatory"],
};

/** ICP industries this agency shows it serves: the industry's words must appear at least twice on its pages. */
export function servedVerticals(text: string, verticals: Vert[]): { key: string; mentions: number }[] {
  const t = text.toLowerCase();
  const out: { key: string; mentions: number }[] = [];
  for (const v of verticals) {
    const terms = new Set<string>([...(VERT_TERMS[v.key] ?? []), v.label.toLowerCase(), v.key.replace(/_/g, " ")]);
    let n = 0;
    for (const term of terms) if (term.length >= 3) n += (t.match(new RegExp(`(^|[^a-z0-9])${esc(term)}([^a-z0-9]|$)`, "g")) ?? []).length;
    if (n >= 2) out.push({ key: v.key, mentions: n });
  }
  return out;
}

const hits = (t: string, re: RegExp) => (t.match(re) ?? []).length;
const RE = {
  fractional: /\b(fractional|outsourced|interim)\s+(cmo|chief marketing officer|marketing (leader|leadership|director))\b|\bfractional cmo\b/gi,
  warehouseWork: /\b(data engineering|data warehouse|data warehousing|analytics engineering|dbt|etl|elt|data stack|data pipeline|reverse etl|data platform)\b/gi,
  revops: /\b(revops|revenue operations|martech|marketing operations|marketing automation|crm implementation|crm consulting|hubspot partner|salesforce partner|sales operations)\b/gi,
  agency: /\b(marketing agency|digital marketing|digital agency|growth agency|seo|content marketing|ppc|paid media|branding|web design|advertising agency|demand generation|lead generation)\b/gi,
  service: /\b(implementation|implement|managed services?|retainer|consult(ing|ancy|ants?)?|integration|onboarding|migration|we (build|manage|run|design|deploy)|our team|agency|done[- ]for[- ]you|engagements?)\b/gi,
  product: /\b(free trial|start (your )?free|sign up (free|now)|pricing plans?|per user per month|request a demo|book a demo|our platform|our software|saas)\b/gi,
  caseStudy: /\b(case stud(y|ies)|our clients|client (list|results|stories)|testimonials?|success stories|trusted by|clients include)\b/gi,
};

export function classifyPartner(text: string): PartnerType | null {
  const f = hits(text, RE.fractional);
  const wh = hits(text, RE.warehouseWork) + 2 * WAREHOUSES.filter(([, re]) => re.test(text)).length;
  const ro = hits(text, RE.revops);
  const ag = hits(text, RE.agency);
  const scores: [PartnerType, number][] = [
    ["fractional_cmo_firm", f * 3],
    ["warehouse_data_partner", wh >= 3 ? wh : 0],
    ["revops_martech_consultancy", ro >= 2 ? ro : 0],
    ["vertical_marketing_agency", ag >= 2 ? ag : 0],
  ];
  scores.sort((a, b) => b[1] - a[1]);
  return scores[0][1] > 0 ? scores[0][0] : null;
}

const STATES = new Set("AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC".split(" "));
const FOREIGN = /\b(United Kingdom|\bUK\b|London|Canada|Toronto|Vancouver|Australia|Sydney|India|Bangalore|Mumbai|Dublin|Ireland|Germany|Berlin|Singapore|New Zealand|South Africa)\b/;

/** City, state and country from a street address ("Austin, TX 78701") or "based in Austin, Texas" wording. Unknown stays null. */
export function locationOf(pages: Page[]): { city: string | null; state: string | null; country: string | null } {
  const ordered = [...pages].sort((a, b) => (/contact|about|home/.test(a.kind) ? 0 : 1) - (/contact|about|home/.test(b.kind) ? 0 : 1));
  for (const p of ordered) {
    const m = p.text.match(/([A-Z][A-Za-z.'\- ]{2,28}),\s*([A-Z]{2})\s+\d{5}(?:-\d{4})?/);
    if (m && STATES.has(m[2])) return { city: m[1].trim(), state: m[2], country: "US" };
  }
  const all = pages.map((p) => p.text).join("\n");
  const b = all.match(/(?:headquartered|based|located) in ([A-Z][A-Za-z.'\- ]{2,28}),\s*([A-Z]{2})\b/);
  if (b && STATES.has(b[2])) return { city: b[1].trim(), state: b[2], country: "US" };
  if (/\bunited states\b|\bUSA\b|\bU\.S\.A?\b/i.test(all) && !FOREIGN.test(all.slice(0, 4000))) return { city: null, state: null, country: "US" };
  if (FOREIGN.test(all)) return { city: null, state: null, country: "other" };
  return { city: null, state: null, country: null };
}

export interface ScoreInput { pages: Page[]; verticals: Vert[]; extraTools?: string[]; headcount?: number | null }
export interface PartnerScore {
  score: number;
  criteria: Crit[];
  type: PartnerType | null;
  served: { key: string; mentions: number }[];
  ecosystems: string[];
  headcount: number | null;
  location: ReturnType<typeof locationOf>;
  usOk: boolean;
  rationale: string;
}

/**
 * Four criteria, 100 points, all from the agency's own site:
 *   Vertical client overlap 30, Warehouse/CRM ecosystem fit 25, Boutique-to-midsize scale (10-250 staff) 25, Service/implementation model 20.
 * A non-US agency is capped below the qualifying score.
 */
export function scorePartner(inp: ScoreInput): PartnerScore {
  const text = inp.pages.map((p) => p.text).join("\n");
  const served = servedVerticals(text, inp.verticals);
  const ecosystems = detectEcosystems(text, inp.extraTools);
  const headcount = inp.headcount ?? parseEmployees(text);
  const location = locationOf(inp.pages);
  const type = classifyPartner(text);
  const crit: Crit[] = [];

  const caseHits = hits(text, RE.caseStudy);
  const overlap = Math.min(30, served.length * 12 + (served.length && caseHits ? 6 : 0));
  crit.push({ id: "vertical_overlap", name: "Vertical client overlap", points: overlap, max: 30, reason: served.length ? `Names ${served.length} of your industries (${served.map((s) => s.key).join(", ")})${caseHits ? " and shows client proof" : ""}` : "Does not show work for your industries" });

  const wh = ecosystems.filter((e) => WAREHOUSE_NAMES.includes(e));
  const crm = ecosystems.filter((e) => !WAREHOUSE_NAMES.includes(e));
  const eco = Math.min(25, (wh.length ? 15 : 0) + (crm.length ? 10 : 0));
  crit.push({ id: "ecosystem_fit", name: "Warehouse / CRM ecosystem fit", points: eco, max: 25, reason: ecosystems.length ? `Works with ${ecosystems.join(", ")}` : "No warehouse or CRM ecosystem named" });

  let scale = 8, scaleReason = "Team size not stated";
  if (headcount != null && headcount > 0) {
    if (headcount >= 10 && headcount <= 250) { scale = 25; scaleReason = `${headcount} staff, boutique to midsize`; }
    else if (headcount > 250 && headcount <= 500) { scale = 12; scaleReason = `${headcount} staff, a little large`; }
    else if (headcount < 10) { scale = 12; scaleReason = `${headcount} staff, very small`; }
    else { scale = 0; scaleReason = `${headcount} staff, too large for a partner`; }
  }
  crit.push({ id: "scale", name: "Boutique-to-midsize scale (10-250 staff)", points: scale, max: 25, reason: scaleReason });

  const svc = new Set((text.toLowerCase().match(RE.service) ?? []).map((s) => s.toLowerCase())).size;
  const prod = hits(text, RE.product);
  let model = svc >= 4 ? 20 : svc >= 2 ? 12 : svc >= 1 ? 6 : 0;
  if (prod >= 3 && svc < 4) model = Math.min(model, 4);
  crit.push({ id: "service_model", name: "Service / implementation model", points: model, max: 20, reason: model >= 12 ? "Sells services and implementation" : prod >= 3 ? "Looks like a software product company" : "Little evidence of a services model" });

  let score = crit.reduce((a, c) => a + c.points, 0);
  const usOk = location.country !== "other";
  if (!usOk) score = Math.min(score, 40);
  const rationale = `${crit.map((c) => `${c.name} ${c.points}/${c.max}: ${c.reason}`).join(". ")}.${usOk ? "" : " Not US-based, so capped below the qualifying score."}`;
  return { score, criteria: crit, type, served, ecosystems, headcount: headcount ?? null, location, usOk, rationale };
}

/** Replace tracked competitor brand names with a neutral phrase (the same name-drop guard the direct emails use). */
export function scrubCompetitorNames(text: string, competitors: { name: string; domain: string }[]): string {
  let out = text;
  for (const c of competitors) {
    const words = new Set<string>();
    for (const part of c.name.split("/")) { const w = part.trim().split(/\s+/)[0]; if (w && w.length >= 4 && !/^(marketing|cloud|enterprise|grow|hub)$/i.test(w)) words.add(w); }
    const stem = c.domain.split(".")[0];
    if (stem.length >= 4) words.add(stem);
    for (const w of words) out = out.replace(new RegExp(`\\b${esc(w)}\\b`, "gi"), "other platforms");
  }
  return out;
}

/* ---------------- decision-maker and phone, strictly from the agency's own pages ---------------- */

import { titleMatcher } from "./icp";

const flat = (s: string) => s.toLowerCase().replace(/[“”"'’`]/g, "").replace(/\s+/g, " ").trim();
const digitsOnly = (s: string) => s.replace(/\D/g, "");

export interface RawLeadership {
  first_name?: string; last_name?: string; title?: string; name_quote?: string; phone?: string; phone_quote?: string;
}
export interface Leadership {
  firstName: string | null; lastName: string | null; title: string | null; name: string | null;
  phone: string | null; phoneSource: "website" | null; dropped: string[];
}

/** A US phone number as written on a page, e.g. (512) 555-0143, 512-555-0143 or +1 512 555 0143. */
export function findPhone(pages: Page[]): string | null {
  const ordered = [...pages].sort((a, b) => (a.kind === "contact" ? 0 : 1) - (b.kind === "contact" ? 0 : 1));
  for (const p of ordered) {
    const m = p.text.match(/(?:\+?1[\s.-]?)?\(?([2-9]\d{2})\)?[\s.-]?(\d{3})[\s.-]?(\d{4})\b/);
    if (m) return `(${m[1]}) ${m[2]}-${m[3]}`;
  }
  return null;
}

/**
 * Keep what Gemini returned ONLY if the pages really say it. A name needs a verbatim quote from the pages that contains both its first
 * and last name; the title must be a partnership/leadership title (Managing Partner, Founder, CEO, VP of Partnerships, Head of Strategy,
 * Managing Director) that is written in the text; a phone number must appear on a page (digit for digit). Anything else is discarded.
 */
export function validateLeadership(raw: RawLeadership | null | undefined, pages: Page[]): Leadership {
  const out: Leadership = { firstName: null, lastName: null, title: null, name: null, phone: null, phoneSource: null, dropped: [] };
  const hay = flat(pages.map((p) => p.text).join("\n"));
  const r = raw ?? {};
  const first = (r.first_name ?? "").trim(), last = (r.last_name ?? "").trim(), title = (r.title ?? "").trim(), quote = flat(r.name_quote ?? "");
  if (first && last) {
    const inQuote = quote.length >= 8 && quote.includes(flat(first)) && quote.includes(flat(last));
    const inPages = quote.length >= 8 && hay.includes(quote);
    const titleOk = !!title && titleMatcher(PARTNER_TITLES)(title) !== 99 && hay.includes(flat(title));
    if (!inQuote || !inPages) out.dropped.push("name is not backed by a quote on the pages");
    else if (!titleOk) out.dropped.push("title is not a partnership/leadership title written on the pages");
    else { out.firstName = first; out.lastName = last; out.title = title; out.name = `${first} ${last}`; }
  }
  const ph = digitsOnly(r.phone ?? "").replace(/^1(?=\d{10}$)/, "");
  if (ph.length === 10) {
    const pageDigits = pages.map((p) => digitsOnly(p.text));
    if (pageDigits.some((d) => d.includes(ph))) { out.phone = `(${ph.slice(0, 3)}) ${ph.slice(3, 6)}-${ph.slice(6)}`; out.phoneSource = "website"; }
    else out.dropped.push("phone number is not on the pages");
  }
  // Gemini missed the number (or no Gemini): fall back to a plain read of the page text. Still only what is written there.
  if (!out.phone) { const p = findPhone(pages); if (p) { out.phone = p; out.phoneSource = "website"; } }
  return out;
}
