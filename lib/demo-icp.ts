import type { Company } from "./ui-types";
import { REGIONS, resolveStates, STATE_NAMES } from "./us-market-sizing";

/**
 * Demo Mode "conversational ICP": plain-English filters applied to the static demo firms. Pure, offline, no AI, no network, no database.
 * It understands a fixed set of phrases (offices, headcount, revenue, named tools, recent growth, "exclude <firm>") and says what it ignored.
 */
export interface DemoFilters {
  minOffices?: number; maxOffices?: number;
  minStaff?: number; maxStaff?: number;
  minRevenueM?: number;
  tools: string[];
  requireGrowth?: boolean;
  exclude: string[];
  /** Region filters the 12 firms by their confirmed office states and the market size by Census state shares. */
  regions: string[];
  /** Market sizing only: the 12 firms are not tagged with their data stack. */
  warehouse: boolean;
}
export const EMPTY_FILTERS: DemoFilters = { tools: [], exclude: [], regions: [], warehouse: false };
export interface ParseResult { filters: DemoFilters; understood: string[]; ignored: string[] }

const n = (s: string) => Number(s.replace(/,/g, ""));
const NUM = "(\\d[\\d,]*)";

export function parseDemoIcp(text: string, knownTools: string[] = [], firmNames: string[] = [], base: DemoFilters = EMPTY_FILTERS): ParseResult {
  const f: DemoFilters = { ...base, tools: [...base.tools], exclude: [...base.exclude], regions: [...(base.regions ?? [])], warehouse: !!base.warehouse };
  const understood: string[] = [];
  const t = text.toLowerCase();
  const used: [number, number][] = [];
  const mark = (m: RegExpMatchArray) => used.push([m.index ?? 0, (m.index ?? 0) + m[0].length]);
  const note = (s: string) => { if (!understood.includes(s)) understood.push(s); };

  // offices / locations
  for (const m of t.matchAll(new RegExp(`${NUM}\\s*(?:-|to|–)\\s*${NUM}\\s*(?:offices?|locations?)`, "g"))) { f.minOffices = n(m[1]); f.maxOffices = n(m[2]); note(`${m[1]} to ${m[2]} offices`); mark(m); }
  for (const m of t.matchAll(new RegExp(`(?:at least|over|more than|minimum of)?\\s*${NUM}\\s*(\\+)?\\s*(?:offices?|locations?)`, "g"))) {
    const pre = t.slice(Math.max(0, (m.index ?? 0) - 12), m.index).match(/(fewer than|less than|under|up to|at most|no more than)\s*$/);
    if (used.some(([a, b]) => (m.index ?? 0) >= a && (m.index ?? 0) < b)) continue;
    if (pre) { f.maxOffices = n(m[1]); note(`at most ${m[1]} offices`); } else { f.minOffices = n(m[1]); note(`${m[1]}+ offices`); }
    mark(m);
  }
  // headcount (attorneys / lawyers / employees / staff)
  const who = "(?:employees?|staff|attorneys?|lawyers?|people)";
  for (const m of t.matchAll(new RegExp(`${NUM}\\s*(?:-|to|–)\\s*${NUM}\\s*${who}`, "g"))) { f.minStaff = n(m[1]); f.maxStaff = n(m[2]); note(`${m[1]} to ${m[2]} people`); mark(m); }
  for (const m of t.matchAll(new RegExp(`(fewer than|less than|under|up to|at most|no more than|over|more than|at least|minimum of)?\\s*${NUM}\\s*(\\+)?\\s*${who}`, "g"))) {
    if (used.some(([a, b]) => (m.index ?? 0) >= a && (m.index ?? 0) < b)) continue;
    const kw = m[1] ?? "";
    if (/fewer|less|under|up to|at most|no more/.test(kw)) { f.maxStaff = n(m[2]); note(`at most ${m[2]} people`); } else { f.minStaff = n(m[2]); note(`${m[2]}+ people`); }
    mark(m);
  }
  // revenue in $ millions / billions
  for (const m of t.matchAll(/(?:revenue|turnover|sales)[^.;,]{0,25}?(over|above|more than|at least|under|below|less than)?\s*\$\s*(\d[\d,.]*)\s*(m|million|b|billion)\b/g)) {
    const v = Number(m[2].replace(/,/g, "")) * (/^b/.test(m[3]) ? 1000 : 1);
    if (/under|below|less/.test(m[1] ?? "")) note(`revenue under $${v}M (not applied: needs published revenue)`); else { f.minRevenueM = v; note(`revenue over $${v}M`); }
    mark(m);
  }
  for (const m of t.matchAll(/\$\s*(\d[\d,.]*)\s*(m|million|b|billion)\b[^.;,]{0,12}(?:\+|or more)?\s*(?:in )?revenue/g)) { const v = Number(m[1].replace(/,/g, "")) * (/^b/.test(m[2]) ? 1000 : 1); f.minRevenueM = v; note(`revenue over $${v}M`); mark(m); }
  // technology the verified sources name
  for (const tool of knownTools) { const i = t.indexOf(tool.toLowerCase().split(" (")[0]); if (i >= 0 && !f.tools.includes(tool)) { f.tools.push(tool); note(`names ${tool.split(" (")[0]} in public sources`); used.push([i, i + tool.length]); } }
  // growth
  const g = t.match(/\b(recent(ly)? (growth|expan\w+)|growing|expansion|expanding|new office|opened an office|merger|combination|lateral|acquisition|growth signal)\b/);
  if (g) { f.requireGrowth = true; note("a recent growth signal"); mark(g); }
  // places (market sizing): state names first, so "West Virginia" is not read as the West
  let rest = t;
  for (const name of Object.values(STATE_NAMES).sort((a, b) => b.length - a.length)) {
    const i = rest.indexOf(name.toLowerCase());
    if (i >= 0 && !/\b(not|no|except|exclude|outside)\s+$/.test(rest.slice(Math.max(0, i - 12), i))) { if (!f.regions.includes(name)) { f.regions.push(name); note(`in ${name}`); } rest = rest.slice(0, i) + " ".repeat(name.length) + rest.slice(i + name.length); }
  }
  for (const [reg, re] of [["Northeast", /\bnorth-?east(ern)?\b/], ["Midwest", /\bmid-?west(ern)?\b/], ["South", /\bsouth(ern)?\b/], ["West", /\bwest(ern)?\b/]] as [string, RegExp][]) {
    if (re.test(rest) && REGIONS[reg] && !f.regions.includes(reg)) { f.regions.push(reg); note(`in the ${reg}`); }
  }
  if (/\b(cloud )?data warehouse\b|\bsnowflake\b|\bbigquery\b|\bdatabricks\b|\bmodern data stack\b/.test(t)) { f.warehouse = true; note("has a cloud data warehouse"); }
  // exclusions: "exclude X", "not X", "without X", "skip X", "no X"
  for (const m of t.matchAll(/\b(?:exclude|excluding|except|skip|not|without|no)\s+([a-z&][a-z&' .-]{2,40})/g)) {
    const phrase = m[1].trim();
    const hit = firmNames.find((nm) => phrase.includes(nm.toLowerCase().split(" ")[0]) && nm.length > 2);
    if (hit && !f.exclude.includes(hit)) { f.exclude.push(hit); note(`exclude ${hit}`); mark(m); }
  }
  // what was not understood: clauses that no rule consumed (US / law firm / mid-sized are already the demo's baseline)
  const BASELINE = /\b(us|u\.s\.|united states|american|mid-?sized|mid-?market|law firms?|firms?|legal|small marketing team|tiny marketing team|lean marketing|marketing team|a|an|the|with|that|have|has|and|of|in|small|tiny|lean)\b/g;
  const ignored = text.split(/[,;.]| and /i).map((s) => s.trim()).filter((s) => s.length > 3).filter((s) => {
    const idx = t.indexOf(s.toLowerCase());
    if (used.some(([a, b]) => idx >= a - 2 && idx < b + 2)) return false;
    if (/^(no|not|without|exclude|skip)\b/.test(s.toLowerCase())) return false;
    // what is left once the baseline words (US, law firms, mid-sized...) are removed: if any real words remain, it was not understood
    return s.toLowerCase().replace(BASELINE, " ").split(/[^a-z0-9$]+/).filter((w) => w.length > 2).length > 0;
  });
  return { filters: f, understood, ignored };
}

export function applyDemoIcp(companies: Company[], f: DemoFilters): { kept: Company[]; dropped: { company: Company; reason: string }[] } {
  const kept: Company[] = []; const dropped: { company: Company; reason: string }[] = [];
  for (const c of companies) {
    const reason = reasonDropped(c, f);
    if (reason) dropped.push({ company: c, reason }); else kept.push(c);
  }
  return { kept, dropped };
}

export function reasonDropped(c: Company, f: DemoFilters): string | null {
  const offices = c.estimatedLocations, staff = c.employeeCount, rev = c.revenueUsdM;
  if (f.exclude.some((x) => c.name.toLowerCase().includes(x.toLowerCase()))) return "You excluded it";
  if (f.minOffices != null && (offices == null || offices < f.minOffices)) return offices == null ? "Office count not verified" : `${offices} offices (needs ${f.minOffices}+)`;
  if (f.maxOffices != null && offices != null && offices > f.maxOffices) return `${offices} offices (needs at most ${f.maxOffices})`;
  if (f.minStaff != null && (staff == null || staff < f.minStaff)) return staff == null ? "Headcount not verified" : `${staff.toLocaleString("en-US")} people (needs ${f.minStaff.toLocaleString("en-US")}+)`;
  if (f.maxStaff != null && staff != null && staff > f.maxStaff) return `${staff.toLocaleString("en-US")} people (needs at most ${f.maxStaff.toLocaleString("en-US")})`;
  if (f.minRevenueM != null && (rev == null || rev < f.minRevenueM)) return rev == null ? "Revenue not published" : `$${Math.round(rev)}M revenue (needs over $${f.minRevenueM}M)`;
  if (f.tools.length && !f.tools.some((t) => c.detectedTools.includes(t))) return `Does not name ${f.tools.map((t) => t.split(" (")[0]).join(" or ")} in public sources`;
  if (f.requireGrowth && !(c.demo?.growth.length)) return "No recent growth signal";
  // Region: the firm needs a confirmed office (or its confirmed headquarters) in one of the chosen states.
  if (f.regions.length) {
    const want = resolveStates(f.regions);
    if (c.demo && !c.demo.officeStates.some((s) => want.includes(s))) return `No confirmed office in ${f.regions.join(", ")}`;
  }
  return null;
}

export const hasFilters = (f: DemoFilters) => f.regions.length > 0 || f.warehouse || f.minOffices != null || f.maxOffices != null || f.minStaff != null || f.maxStaff != null || f.minRevenueM != null || f.tools.length > 0 || !!f.requireGrowth || f.exclude.length > 0;
