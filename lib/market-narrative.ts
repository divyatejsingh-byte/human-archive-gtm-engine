/**
 * ICP-driven market narrative for Step 02 (Market & Competitors).
 *
 * Pure module: no database, no network, no heavy imports, so it is safe to import from a client component and easy to test.
 * The route (app/api/competitors/narrative/route.ts) reads the stored data, calls `buildInput`, then either `deterministicNarrative`
 * or `aiNarrative` (which receives the Gemini call as a function), and caches the result.
 *
 * Grounding rules (enforced here, not just requested from the model):
 *  - The model sees only the supplied input. Part 3 (weaknesses) is built ONLY from stored, verbatim review/community quotes, each with its source.
 *  - Every sentence the model writes is checked: declared competitor names must exist in the input, no tracked competitor the input does
 *    not contain may be named, no number may appear that is not in the input, and no unfamiliar proper noun may appear. Failing sentences are dropped.
 *  - The wedge sentence may never name a competitor.
 *  - A part with no stored data is never written: it says "No analysed data yet" and says how to get the data.
 *  - "Based on" lists are computed from the input, never taken from the model.
 */
import type { IcpCriteria } from "../config/icp-rules";

/* ------------------------------------------------------------------ */
/* Sectors                                                             */
/* ------------------------------------------------------------------ */

export type SectorId = "legal" | "tax_accounting" | "advisory";

export interface SectorDef {
  id: SectorId;
  label: string;
  /** ICP vertical keys that feed the sector narrative. */
  icpKeys: string[];
  /** A competitor "serves" this sector when one of its stored sector tags matches. */
  tagRe: RegExp;
  /** Whitespace items that mention the sector. */
  wsRe: RegExp;
}

export const SECTORS: SectorDef[] = [
  { id: "legal", label: "Legal", icpKeys: ["legal"], tagRe: /(law|legal|attorney|lawyer|litigation)/i, wsRe: /(law|legal|attorney|lawyer|litigation|clio|mycase)/i },
  { id: "tax_accounting", label: "Tax & Accounting", icpKeys: ["accounting", "taxation"], tagRe: /(account|tax|cpa|bookkeep|audit)/i, wsRe: /(account|tax|cpa|bookkeep|audit|taxdome|karbon|cch)/i },
  { id: "advisory", label: "Corporate Advisory", icpKeys: ["compliance", "advisory", "other"], tagRe: /(compliance|advis|consult|regulat|entity|filing|corporate|financial services)/i, wsRe: /(compliance|advis|consult|regulat|entity|filing|corporate)/i },
];

export const sectorDef = (id: string): SectorDef | undefined => SECTORS.find((s) => s.id === id);
export const isSectorId = (id: unknown): id is SectorId => typeof id === "string" && SECTORS.some((s) => s.id === id);
export const servesSector = (tags: string[], sector: SectorDef) => tags.some((t) => sector.tagRe.test(t));

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export type PartId = "sector" | "rivals" | "weaknesses" | "whitespace";

export interface RawQuote { quote: string; source: string; source_url: string; theme: string }
export interface RawCompetitor {
  name: string; category: string; analysisSource: string; sectorsServed: string[]; pricingModelSummary: string | null; reviewQuotes: RawQuote[];
}
export interface RawItem { title: string; detail: string; evidence_competitors: string[] }
export interface RawWhitespace {
  underservedSegments: RawItem[]; unmetProductGaps: RawItem[]; pricingModelGaps: RawItem[]; recommendedGtmWedges: RawItem[];
  summary: string | null; source: string;
}
export interface RawIcp {
  criteria: IcpCriteria;
  target_verticals: { key: string; label: string; industry_context_prompt: string }[];
}

export interface WeaknessFact { theme: string; label: string; count: number; sources: { label: string; url: string }[]; quote: string }
export interface RivalFact {
  name: string; category: string; sectors: string[]; pricing: string | null; evidence: "scraped" | "starter"; weaknesses: WeaknessFact[];
}
export interface NarrativeInput {
  sector: SectorId;
  label: string;
  icp: { industries: { key: string; label: string; context: string }[]; headcount: string; revenue: string; geographies: string[]; minLocations: number; maxMarketingTeam: number; legacyTools: string[] };
  rivals: RivalFact[];
  /** Every tracked competitor name (also those that do not serve this sector). Used for checking only, never sent to the model. */
  trackedNames: string[];
  whitespace: { source: string; summary: string | null; marketWide: boolean; opening: RawItem[]; wedges: RawItem[] } | null;
}

export interface BasedOn { label: string; url?: string }
export interface NarrativePart {
  id: PartId;
  title: string;
  sentences: string[];
  basedOn: BasedOn[];
  /** True when there is no stored data for this part. `sentences` then holds the "No analysed data yet" line. */
  empty: boolean;
  howTo?: string;
  /** Part 4 only: the recommended wedge, written without naming any competitor. */
  wedge?: string;
}
export interface Narrative {
  sector: SectorId;
  label: string;
  mode: "ai" | "summary";
  parts: NarrativePart[];
  inputHash: string;
  note?: string;
}

export const NO_DATA = "No analysed data yet";
export const PART_TITLES: Record<PartId, string> = {
  sector: "What is changing",
  rivals: "Who else sells here",
  weaknesses: "Where rivals fall short",
  whitespace: "The opening for Sortment",
};
const HOW_TO: Record<PartId, string> = {
  sector: "Add this industry to your ICP in the ICP and Matrix Config tab; the narrative is written from it.",
  rivals: "Open Data and refresh, then analyse the competitors. Each rival's sectors are read from its own website.",
  weaknesses: "Open Data and refresh, then analyse the competitors. Weaknesses are only taken from review and community snippets that are actually found.",
  whitespace: "Open Data and refresh, then re-synthesize the market gaps once the competitors are analysed.",
};

const THEME_LABEL: Record<string, string> = {
  steep_learning_curve: "a steep learning curve", implementation_time: "long implementation", shelfware: "unused features",
  pricing_overages: "pricing overages and contracts", syncing_issues: "syncing problems", poor_deliverability: "poor deliverability",
};
const CATEGORY_FALLBACK: Record<string, string> = {
  enterprise_martech: "Enterprise Martech", warehouse_native: "Warehouse-Native", vertical_incumbent: "Vertical Incumbent", smb_email_crm: "SMB Email / CRM",
};

/* ------------------------------------------------------------------ */
/* Text helpers                                                        */
/* ------------------------------------------------------------------ */

const money = (m: number) => (m >= 1000 ? `$${m / 1000}B` : `$${m}M`);
const num = (n: number) => n.toLocaleString("en-US");
const join = (xs: string[]) => (xs.length <= 1 ? xs.join("") : xs.length === 2 ? `${xs[0]} and ${xs[1]}` : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const endSentence = (s: string) => { const t = clean(s); return !t ? "" : /[.!?]$/.test(t) ? t : `${t}.`; };
export const splitSentences = (s: string) => clean(s).split(/(?<=[.!?])\s+/).filter(Boolean);
const firstSentence = (s: string) => splitSentences(s)[0] ?? "";

/** Short stable hash of the input: lets the UI say a cached narrative is out of date. */
export function hashInput(x: unknown): string {
  const s = JSON.stringify(x);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

const GENERIC_BRAND_WORDS = /^(marketing|cloud|enterprise|grow|hub|with|this|that|the)$/i;
/** Brand words of a competitor name: "ServiceTitan Marketing Pro" -> ["ServiceTitan"]; "ActiveCampaign / Mailchimp" -> both. */
function brandWords(name: string): string[] {
  return name.split(/[\s/]+/).filter((w) => w.length >= 4 && !GENERIC_BRAND_WORDS.test(w)).map((w) => w.replace(/[^A-Za-z0-9]/g, "")).filter((w) => w.length >= 4);
}
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Which of `names` does the text mention (full name or any brand word, whole-word, case-insensitive)? */
export function mentionedNames(text: string, names: string[]): string[] {
  return names.filter((n) => {
    if (new RegExp(`\\b${esc(n)}\\b`, "i").test(text)) return true;
    return brandWords(n).some((b) => new RegExp(`\\b${esc(b)}\\b`, "i").test(text));
  });
}

/* ------------------------------------------------------------------ */
/* Building the input from stored data                                 */
/* ------------------------------------------------------------------ */

const sourceLabel = (q: RawQuote) => clean(q.source) || "web";

/** Aggregates stored verbatim quotes into per-theme weaknesses. Quotes without a theme or source link carry no usable evidence and are skipped. */
function weaknessesOf(quotes: RawQuote[]): WeaknessFact[] {
  const by = new Map<string, WeaknessFact>();
  for (const q of quotes) {
    if (!q?.theme || !q.source_url || !clean(q.quote)) continue;
    const cur = by.get(q.theme) ?? { theme: q.theme, label: THEME_LABEL[q.theme] ?? q.theme.replace(/_/g, " "), count: 0, sources: [], quote: clean(q.quote).slice(0, 220) };
    cur.count++;
    if (!cur.sources.some((s) => s.url === q.source_url)) cur.sources.push({ label: sourceLabel(q), url: q.source_url });
    by.set(q.theme, cur);
  }
  return [...by.values()].sort((a, b) => b.count - a.count);
}

export function buildInput(args: {
  sector: SectorDef;
  icp: RawIcp;
  competitors: RawCompetitor[];
  whitespace: RawWhitespace | null;
  categoryLabels?: Record<string, string>;
}): NarrativeInput {
  const { sector, icp, competitors, whitespace } = args;
  const labels = { ...CATEGORY_FALLBACK, ...(args.categoryLabels ?? {}) };
  const c = icp.criteria;

  const industries = icp.target_verticals.filter((v) => sector.icpKeys.includes(v.key)).map((v) => ({ key: v.key, label: v.label, context: clean(v.industry_context_prompt) }));
  const headcount = c.max_employees > 0 ? `${num(c.min_employees)} to ${num(c.max_employees)} employees` : `${num(c.min_employees)} or more employees`;
  const revenue = c.max_revenue_usd_m > 0 ? `${money(c.min_revenue_usd_m)} to ${money(c.max_revenue_usd_m)} in revenue` : `over ${money(c.min_revenue_usd_m)} in revenue`;

  const rivals: RivalFact[] = competitors
    .filter((x) => x.analysisSource !== "pending" && servesSector(x.sectorsServed ?? [], sector))
    .map((x) => ({
      name: x.name, category: labels[x.category] ?? x.category, sectors: x.sectorsServed, pricing: clean(x.pricingModelSummary) || null,
      evidence: x.analysisSource === "starter" ? ("starter" as const) : ("scraped" as const), weaknesses: weaknessesOf(x.reviewQuotes ?? []),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const rivalNames = new Set(rivals.map((r) => r.name));
  let ws: NarrativeInput["whitespace"] = null;
  if (whitespace && whitespace.source !== "none") {
    const all = [...whitespace.underservedSegments, ...whitespace.unmetProductGaps, ...whitespace.pricingModelGaps];
    const wedges = whitespace.recommendedGtmWedges;
    const relevant = (i: RawItem) => sector.wsRe.test(`${i.title} ${i.detail}`) || (i.evidence_competitors ?? []).some((n) => rivalNames.has(n));
    let opening = all.filter(relevant);
    let wedgePick = wedges.filter(relevant);
    const marketWide = !opening.length && !wedgePick.length;
    if (marketWide) { opening = all.slice(0, 3); wedgePick = wedges.slice(0, 2); }
    if (opening.length || wedgePick.length) {
      ws = { source: whitespace.source, summary: whitespace.summary ? clean(whitespace.summary) : null, marketWide, opening: opening.slice(0, 4), wedges: wedgePick.slice(0, 3) };
    }
  }

  return {
    sector: sector.id, label: sector.label,
    icp: { industries, headcount, revenue, geographies: c.target_geographies, minLocations: c.min_locations, maxMarketingTeam: c.max_marketing_team_size, legacyTools: c.legacy_tools_watched },
    rivals, trackedNames: competitors.map((x) => x.name), whitespace: ws,
  };
}

/* ------------------------------------------------------------------ */
/* Which parts have data, and what each part is based on               */
/* ------------------------------------------------------------------ */

const hasPart = {
  sector: (i: NarrativeInput) => i.icp.industries.length > 0,
  rivals: (i: NarrativeInput) => i.rivals.length > 0,
  weaknesses: (i: NarrativeInput) => i.rivals.some((r) => r.weaknesses.length > 0),
  whitespace: (i: NarrativeInput) => !!i.whitespace,
};

function basedOn(id: PartId, i: NarrativeInput): BasedOn[] {
  if (id === "sector") {
    return [
      ...i.icp.industries.map((x) => ({ label: `ICP industry: ${x.label}` })),
      { label: `ICP rules: ${i.icp.headcount}, ${i.icp.revenue}, ${i.icp.minLocations}+ offices` },
      ...(i.icp.legacyTools.length ? [{ label: `Legacy tools watched: ${i.icp.legacyTools.join(", ")}` }] : []),
    ];
  }
  if (id === "rivals") {
    const starters = i.rivals.filter((r) => r.evidence === "starter").length;
    return [
      { label: `${i.rivals.length} stored competitor profile${i.rivals.length === 1 ? "" : "s"} tagged for ${i.label}` },
      ...(starters ? [{ label: `${starters} of them are starter notes, not yet scraped` }] : []),
    ];
  }
  if (id === "weaknesses") {
    const out: BasedOn[] = [];
    for (const r of i.rivals) for (const w of r.weaknesses) for (const s of w.sources.slice(0, 2)) if (out.length < 8 && !out.some((o) => o.url === s.url)) out.push({ label: `${r.name}: ${s.label}`, url: s.url });
    return out;
  }
  const w = i.whitespace!;
  return [{ label: w.source === "gemini" ? "Stored market gap analysis (Gemini, from analysed profiles)" : "Stored market gap analysis (starter notes, unverified)" }, ...(w.marketWide ? [{ label: "Market-wide: no gap is tagged for this sector specifically" }] : [])];
}

function emptyPart(id: PartId, why?: string): NarrativePart {
  return { id, title: PART_TITLES[id], sentences: [why ? `${NO_DATA}. ${why}` : `${NO_DATA}.`], basedOn: [], empty: true, howTo: HOW_TO[id] };
}

/* ------------------------------------------------------------------ */
/* Deterministic summary (no Gemini)                                   */
/* ------------------------------------------------------------------ */

const wedgeOk = (text: string, i: NarrativeInput) => !mentionedNames(text, i.trackedNames).length;

function deterministicSentences(id: PartId, i: NarrativeInput): { sentences: string[]; wedge?: string } {
  if (id === "sector") {
    const ind = i.icp.industries;
    const out = [
      `The firms we target in ${i.label} have ${i.icp.headcount} and ${i.icp.revenue}, with at least ${i.icp.minLocations} offices and a marketing team of ${i.icp.maxMarketingTeam} or fewer.`,
      ...ind.slice(0, 2).map((x) => endSentence(firstSentence(x.context))),
    ];
    if (i.icp.legacyTools.length) out.push(`Their client data is usually spread across tools such as ${join(i.icp.legacyTools.slice(0, 6))}.`);
    return { sentences: out.filter(Boolean).slice(0, 4) };
  }
  if (id === "rivals") {
    const names = i.rivals.map((r) => r.name);
    const byCat = new Map<string, number>();
    for (const r of i.rivals) byCat.set(r.category, (byCat.get(r.category) ?? 0) + 1);
    const out = [
      `${names.length} tracked competitor${names.length === 1 ? " serves" : "s serve"} ${i.label}: ${join(names.slice(0, 6))}${names.length > 6 ? ` and ${names.length - 6} more` : ""}.`,
      `By type: ${join([...byCat.entries()].map(([c, n]) => `${n} ${c}`))}.`,
    ];
    const priced = i.rivals.filter((r) => r.pricing).slice(0, 2);
    for (const r of priced) out.push(`${r.name} pricing: ${endSentence(firstSentence(r.pricing!)).replace(/\.$/, "")}.`);
    return { sentences: out.slice(0, 4) };
  }
  if (id === "weaknesses") {
    const out: string[] = [];
    for (const r of i.rivals.filter((x) => x.weaknesses.length).sort((a, b) => b.weaknesses.reduce((s, w) => s + w.count, 0) - a.weaknesses.reduce((s, w) => s + w.count, 0)).slice(0, 4)) {
      const top = r.weaknesses.slice(0, 2);
      const srcs = [...new Set(top.flatMap((w) => w.sources.map((s) => s.label)))];
      const n = top.reduce((s, w) => s + w.count, 0);
      out.push(`Reviewers of ${r.name} point to ${join(top.map((w) => w.label))} (${n} snippet${n === 1 ? "" : "s"} from ${join(srcs)}).`);
    }
    return { sentences: out };
  }
  const w = i.whitespace!;
  const out: string[] = [];
  const unique = (xs: RawItem[]) => xs.filter((x, idx) => xs.findIndex((y) => y.title === x.title) === idx);
  for (const it of unique(w.opening).slice(0, 2)) out.push(endSentence(`${it.title}: ${firstSentence(it.detail)}`));
  if (w.summary && w.source !== "starter" && out.length < 3) out.push(endSentence(firstSentence(w.summary)));
  if (w.marketWide) out.push(`This gap is market-wide: no stored gap is tagged for ${i.label} specifically.`);
  // Wedge: the first stored wedge that names no competitor.
  let wedge: string | undefined;
  for (const it of w.wedges) {
    const t = endSentence(`${it.title}: ${firstSentence(it.detail)}`);
    if (wedgeOk(t, i)) { wedge = t; break; }
    if (wedgeOk(it.title, i)) { wedge = endSentence(it.title); break; }
  }
  return { sentences: out.slice(0, 4), wedge };
}

export function deterministicNarrative(i: NarrativeInput, note?: string): Narrative {
  const ids: PartId[] = ["sector", "rivals", "weaknesses", "whitespace"];
  const parts = ids.map((id): NarrativePart => {
    if (!hasPart[id](i)) {
      return emptyPart(id, id === "rivals" ? `No tracked competitor is tagged for ${i.label} yet.` : id === "weaknesses" && i.rivals.length ? "No review or community snippets are stored for the rivals in this sector." : undefined);
    }
    const { sentences, wedge } = deterministicSentences(id, i);
    if (!sentences.length && !wedge) return emptyPart(id);
    return { id, title: PART_TITLES[id], sentences, basedOn: basedOn(id, i), empty: false, wedge };
  });
  return { sector: i.sector, label: i.label, mode: "summary", parts, inputHash: hashInput(i), note };
}

/* ------------------------------------------------------------------ */
/* Gemini: write only from the supplied input, then validate           */
/* ------------------------------------------------------------------ */

const sent = { type: "OBJECT", properties: { text: { type: "STRING" }, competitors_mentioned: { type: "ARRAY", items: { type: "STRING" } } }, required: ["text", "competitors_mentioned"] };
const sentList = { type: "ARRAY", items: sent };
export const NARRATIVE_SCHEMA = {
  type: "OBJECT",
  properties: { sector_narrative: sentList, rival_landscape: sentList, rival_weaknesses: sentList, whitespace: sentList, wedge: sent },
  required: ["sector_narrative", "rival_landscape", "rival_weaknesses", "whitespace", "wedge"],
};

export const NARRATIVE_SYSTEM = `You write a short market narrative for Sortment, an AI-native lifecycle marketing platform for traditional professional-services firms, for ONE sector at a time.
Write ONLY from the JSON supplied in the prompt. It is the complete set of facts you may use.
Hard rules:
- Use no outside knowledge: no extra facts, no invented competitors, tools, customers, prices, quotes or trends.
- Use no numbers or statistics unless the same number appears in the input.
- Plain, calm, specific English for a busy operator. No hype, no adjectives like "powerful" or "seamless", no emoji, no buzzwords.
- Each section is 2 to 4 short sentences. Leave a section as an empty array when its input block is empty or null.
- sector_narrative: what is changing for firms of the ICP's size in this sector, from the ICP industries' context, the headcount, revenue and office rules and the legacy tools.
- rival_landscape: which listed rivals serve this sector and how (their type, sectors and pricing).
- rival_weaknesses: only weaknesses listed under a rival's "weaknesses", and say where they were found (the sources named there).
- whitespace: the opening for Sortment, from the supplied whitespace items.
- wedge: ONE sentence recommending where Sortment should start. It must NOT name or hint at any competitor or tool.
- In competitors_mentioned list every competitor name your sentence uses, exactly as spelled in the input; use an empty array if none.
- If the input says evidence is "starter", say it is unverified.`;

export interface AiOutput {
  sector_narrative?: { text?: string; competitors_mentioned?: string[] }[];
  rival_landscape?: { text?: string; competitors_mentioned?: string[] }[];
  rival_weaknesses?: { text?: string; competitors_mentioned?: string[] }[];
  whitespace?: { text?: string; competitors_mentioned?: string[] }[];
  wedge?: { text?: string; competitors_mentioned?: string[] };
}

/** The data block the model gets: only parts that have stored data. Nothing else (no tracked-name list). */
export function promptData(i: NarrativeInput) {
  return {
    sector: i.label,
    sector_narrative: hasPart.sector(i) ? { icp_industries: i.icp.industries, headcount_rule: i.icp.headcount, revenue_rule: i.icp.revenue, target_geographies: i.icp.geographies, minimum_offices: i.icp.minLocations, max_marketing_team_size: i.icp.maxMarketingTeam, legacy_tools_watched: i.icp.legacyTools } : null,
    rival_landscape: hasPart.rivals(i) ? { rivals_count: i.rivals.length, rivals: i.rivals.map((r) => ({ name: r.name, type: r.category, sectors_served: r.sectors, pricing: r.pricing, evidence: r.evidence })) } : null,
    rival_weaknesses: hasPart.weaknesses(i) ? i.rivals.filter((r) => r.weaknesses.length).map((r) => ({ rival: r.name, weaknesses: r.weaknesses.map((w) => ({ weakness: w.label, snippets: w.count, sources: [...new Set(w.sources.map((s) => s.label))], example_quote: w.quote })) })) : null,
    whitespace: i.whitespace ? { evidence: i.whitespace.source === "gemini" ? "analysed" : "starter (unverified)", market_wide: i.whitespace.marketWide, summary: i.whitespace.summary, gaps: i.whitespace.opening, recommended_wedges: i.whitespace.wedges } : null,
  };
}

// Capitalised words that are fine even when they are not in the input.
const PROPER_OK = new Set(["sortment", "icp", "ai", "us", "usa", "cpa", "crm", "smb", "b2b", "g2", "capterra", "reddit", "i", "a"]);

// Ordinary words that may open a sentence without being in the input.
const COMMON_STARTERS = new Set(("the these those this that most many some several both each all any every no one two three four five six while where because although when as with without in on for across among at by from instead today there they it its their we our " +
  "start lead begin offer focus build run use keep help and but so also still only even other another such however meanwhile overall together firms firm rivals rival reviewers reviewer competitors competitor teams team clients client customers outreach pricing tracked stored " +
  "legal tax accounting advisory compliance sortment weaknesses weakness opening openings gap gaps wedge sector sectors market markets landscape tools tool data lists list contracts contract reviews review snippets snippet quotes sources source").split(" "));

/**
 * Checks one model sentence against the input. Returns a reason when it must be dropped, otherwise null.
 *  - declared competitors must exist in the input
 *  - no tracked competitor may be named unless it appears in the input
 *  - every number must appear in the input
 *  - no unfamiliar capitalised word (a possible invented name)
 */
export function checkSentence(s: { text?: string; competitors_mentioned?: string[] }, ctx: { allowed: string[]; trackedNames: string[]; haystack: string; vocab: Set<string>; numbers: Set<string> }): string | null {
  const text = clean(s?.text);
  if (text.length < 8) return "empty";
  const allowedLc = new Set(ctx.allowed.map((n) => n.toLowerCase()));
  for (const n of s.competitors_mentioned ?? []) if (!allowedLc.has(clean(n).toLowerCase())) return `unknown competitor "${n}"`;
  for (const n of mentionedNames(text, ctx.trackedNames)) {
    const inInput = ctx.haystack.includes(n.toLowerCase()) || brandWords(n).some((b) => ctx.vocab.has(b.toLowerCase()));
    if (!inInput) return `competitor "${n}" is not in the input`;
  }
  for (const m of text.match(/\d[\d,.]*/g) ?? []) {
    const t = m.replace(/[.,]+$/, "").replace(/,/g, "");
    if (t && !ctx.numbers.has(t)) return `number "${t}" is not in the input`;
  }
  for (const sen of splitSentences(text)) {
    const words = sen.match(/[A-Za-z0-9&][A-Za-z0-9&'.-]*/g) ?? [];
    for (let k = 0; k < words.length; k++) {
      const w = words[k].replace(/['.]+$/, "");
      if (!/^[A-Z]/.test(w) || w.length < 2) continue;
      const lc = w.toLowerCase();
      if (PROPER_OK.has(lc) || ctx.vocab.has(lc) || ctx.vocab.has(lc.replace(/'s$/, ""))) continue;
      if (k === 0 && COMMON_STARTERS.has(lc)) continue; // a sentence-initial capital is not evidence of a name
      return `unfamiliar name "${w}"`;
    }
  }
  return null;
}

export interface AiResult { narrative: Narrative; dropped: { text: string; reason: string }[] }

/** Turns the model output into a narrative: validates every sentence, and falls back to the deterministic text per part. */
export function narrativeFromAi(i: NarrativeInput, raw: AiOutput): AiResult {
  const det = deterministicNarrative(i);
  const data = promptData(i);
  const haystack = JSON.stringify(data).toLowerCase();
  const vocab = new Set((haystack.match(/[a-z0-9&][a-z0-9&'.-]*/g) ?? []).map((w) => w.replace(/['.]+$/, "")));
  const allowed = [...new Set([...i.rivals.map((r) => r.name), ...(i.whitespace?.opening ?? []).flatMap((x) => x.evidence_competitors ?? []), ...(i.whitespace?.wedges ?? []).flatMap((x) => x.evidence_competitors ?? []), ...i.icp.legacyTools])].filter((n) => i.trackedNames.includes(n) || i.icp.legacyTools.includes(n));
  const numbers = new Set((haystack.match(/\d[\d,.]*/g) ?? []).map((n) => n.replace(/[.,]+$/, "").replace(/,/g, "")));
  const ctx = { allowed, trackedNames: i.trackedNames, haystack, vocab, numbers };
  const dropped: { text: string; reason: string }[] = [];
  const keep = (list: AiOutput["sector_narrative"]) => {
    const out: string[] = [];
    for (const s of list ?? []) {
      const reason = checkSentence(s, ctx);
      if (reason) { dropped.push({ text: clean(s?.text), reason }); continue; }
      out.push(endSentence(s.text!));
    }
    return out.slice(0, 4);
  };
  const fromModel: Record<PartId, string[]> = {
    sector: hasPart.sector(i) ? keep(raw.sector_narrative) : [],
    rivals: hasPart.rivals(i) ? keep(raw.rival_landscape) : [],
    weaknesses: hasPart.weaknesses(i) ? keep(raw.rival_weaknesses) : [],
    whitespace: hasPart.whitespace(i) ? keep(raw.whitespace) : [],
  };

  // The wedge may not name any tracked competitor (or any declared one), whatever the input contains.
  let wedge: string | undefined;
  if (hasPart.whitespace(i) && raw.wedge?.text) {
    const t = clean(raw.wedge.text);
    const reason = (raw.wedge.competitors_mentioned ?? []).length ? "wedge declares a competitor" : mentionedNames(t, i.trackedNames).length ? "wedge names a competitor" : checkSentence(raw.wedge, ctx);
    if (reason) dropped.push({ text: t, reason }); else wedge = endSentence(splitSentences(t)[0] ?? t);
  }

  let fallbacks = 0;
  const parts = det.parts.map((p): NarrativePart => {
    if (p.empty) return p;
    const s = fromModel[p.id];
    if (!s.length) { fallbacks++; return p; }
    if (p.id === "whitespace") return { ...p, sentences: s, wedge: wedge ?? p.wedge };
    return { ...p, sentences: s };
  });
  const usedModel = parts.some((p) => !p.empty && fromModel[p.id].length > 0);
  const note = !usedModel ? "The model's text did not pass the grounding checks, so the plain summary is shown." : dropped.length || fallbacks ? `${dropped.length} generated sentence${dropped.length === 1 ? "" : "s"} failed the grounding checks and ${dropped.length === 1 ? "was" : "were"} left out.` : undefined;
  return { narrative: { ...det, mode: usedModel ? "ai" : "summary", parts, note }, dropped };
}

/** Writes the narrative with the supplied model call (Gemini in production, a mock in tests). Never throws: falls back to the plain summary. */
export async function aiNarrative(i: NarrativeInput, ask: (a: { system: string; prompt: string; schema: Record<string, unknown> }) => Promise<unknown>): Promise<AiResult> {
  const any = (["sector", "rivals", "weaknesses", "whitespace"] as PartId[]).some((id) => hasPart[id](i));
  if (!any) return { narrative: deterministicNarrative(i), dropped: [] };
  try {
    const raw = (await ask({ system: NARRATIVE_SYSTEM, prompt: JSON.stringify(promptData(i)), schema: NARRATIVE_SCHEMA })) as AiOutput;
    return narrativeFromAi(i, raw ?? {});
  } catch (e) {
    return { narrative: deterministicNarrative(i, `The model could not be reached (${(e as Error).message.slice(0, 80)}), so the plain summary is shown.`), dropped: [] };
  }
}

/** Age in plain words. */
export function ageText(iso: string | Date | null | undefined, now = Date.now()): string {
  if (!iso) return "never";
  const ms = now - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 60_000) return "just now";
  const m = Math.floor(ms / 60_000);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} hour${h === 1 ? "" : "s"} ago`;
  return `${Math.floor(h / 24)} days ago`;
}
