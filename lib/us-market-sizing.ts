import susb from "./data/susb-2021.json";

/**
 * US market sizing: TAM > SAM > SOM, from real US Census Bureau SUSB 2021 firm counts plus a few clearly labelled modelled factors.
 * Pure and deterministic: no network, no database, no AI. Every number on the card traces to a step in `SizingResult.steps`.
 *
 *   TAM  every US employer firm with 20+ employees in the chosen industries              (Census count)
 *   SAM  TAM narrowed by headcount, revenue, region, offices and data-warehouse readiness (Census counts x modelled factors)
 *   SOM  the accounts a small team can realistically work in 12-18 months, times a win rate (modelled)
 * SOM <= SAM <= TAM holds for every input by construction.
 */

export type SectorId = "5411" | "5412" | "5416" | "523";
export const SECTORS: { id: SectorId; label: string; short: string; proxy: "54" | "52" }[] = [
  { id: "5411", label: "Legal Services", short: "Legal", proxy: "54" },
  { id: "5412", label: "Accounting, Tax Preparation, Bookkeeping & Payroll", short: "Accounting & tax", proxy: "54" },
  { id: "5416", label: "Management, Scientific & Technical Consulting", short: "Corporate advisory", proxy: "54" },
  { id: "523", label: "Securities, Financial Advisory & Wealth Management", short: "Financial advisory", proxy: "52" },
];

/** Census SUSB enterprise-size brackets from 20 employees up (lo, hi inclusive). */
export const BRACKETS: { key: string; lo: number; hi: number }[] = [
  { key: "20-24", lo: 20, hi: 24 }, { key: "25-29", lo: 25, hi: 29 }, { key: "30-34", lo: 30, hi: 34 }, { key: "35-39", lo: 35, hi: 39 }, { key: "40-49", lo: 40, hi: 49 },
  { key: "50-74", lo: 50, hi: 74 }, { key: "75-99", lo: 75, hi: 99 }, { key: "100-149", lo: 100, hi: 149 }, { key: "150-199", lo: 150, hi: 199 }, { key: "200-299", lo: 200, hi: 299 },
  { key: "300-399", lo: 300, hi: 399 }, { key: "400-499", lo: 400, hi: 499 }, { key: "500-749", lo: 500, hi: 749 }, { key: "750-999", lo: 750, hi: 999 },
  { key: "1000-1499", lo: 1000, hi: 1499 }, { key: "1500-1999", lo: 1500, hi: 1999 }, { key: "2000-2499", lo: 2000, hi: 2499 }, { key: "2500-4999", lo: 2500, hi: 4999 }, { key: "5000+", lo: 5000, hi: 9999 },
];

type Cell = [number, number];
type Geo = { total: Cell; b: Record<string, Cell> };
const DATA = (susb as unknown as { data: Record<string, Record<string, Geo>> }).data;
export const SUSB_SOURCE = { name: (susb as unknown as { source: string }).source, url: (susb as unknown as { url: string }).url };

/* ---------------- states and regions (US Census regions) ---------------- */
export const STATE_NAMES: Record<string, string> = { AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming" };
export const REGIONS: Record<string, string[]> = {
  Northeast: ["CT", "ME", "MA", "NH", "RI", "VT", "NJ", "NY", "PA"],
  Midwest: ["IL", "IN", "MI", "OH", "WI", "IA", "KS", "MN", "MO", "NE", "ND", "SD"],
  South: ["DE", "DC", "FL", "GA", "MD", "NC", "SC", "VA", "WV", "AL", "KY", "MS", "TN", "AR", "LA", "OK", "TX"],
  West: ["AZ", "CO", "ID", "MT", "NV", "NM", "UT", "WY", "AK", "CA", "HI", "OR", "WA"],
};
/** Region names, state names or postal codes -> postal codes. Unknown entries are ignored. */
export function resolveStates(places: string[]): string[] {
  const out = new Set<string>();
  for (const p of places) {
    const t = p.trim();
    const region = Object.keys(REGIONS).find((r) => r.toLowerCase() === t.toLowerCase());
    if (region) { REGIONS[region].forEach((s) => out.add(s)); continue; }
    const code = Object.keys(STATE_NAMES).find((c) => c === t.toUpperCase() || STATE_NAMES[c].toLowerCase() === t.toLowerCase());
    if (code) out.add(code);
  }
  return [...out];
}

/* ---------------- assumptions (everything modelled is here, in one place) ---------------- */
export interface Assumptions { acv: number; reachCapacity: number; winRate: number; warehouseShare: number; revenuePerEmployee: Record<SectorId, number> }
export const DEFAULT_ASSUMPTIONS: Assumptions = {
  acv: 175_000,            // blended annual contract value, middle of $150K-$200K
  reachCapacity: 250,      // accounts a small team can work through outbound + events + partners in 12-18 months (150-300)
  winRate: 0.065,          // realistic win rate on worked accounts (5-8%)
  warehouseShare: 0.3,     // share of mid-sized firms with a cloud data warehouse or modern data stack
  revenuePerEmployee: { "5411": 250_000, "5412": 160_000, "5416": 190_000, "523": 300_000 }, // used to turn a revenue floor into a headcount floor
};

export interface SizingInput {
  sectors: SectorId[];
  minEmployees: number;   // headcount floor from the ICP
  minRevenueM: number;    // revenue floor in $M (0 = none)
  regions: string[];      // region names, state names or postal codes; empty = all US
  minOffices: number;     // 0 or 1 = no multi-office requirement
  warehouse: boolean;     // requires a cloud data warehouse / modern data stack
}

export interface SizeStep { label: string; detail: string; kind: "census" | "modeled"; firmsAfter: number }
export interface Tier { firms: number; potential: number }
export interface SizingResult {
  tam: Tier; sam: Tier; som: Tier & { wins: number };
  steps: SizeStep[];
  baseline: { sector: SectorId; label: string; total: number; atLeast20: number; atLeast50: number; atLeast100: number }[];
  effectiveMinEmployees: Record<string, number>;
  statesUsed: string[];
  assumptions: Assumptions;
}

/* ---------------- Census lookups ---------------- */
const cell = (g: Geo | undefined, key: string): Cell => g?.b[key] ?? [0, 0];

/** Firms (and establishments) with at least `minEmp` employees, interpolating inside a bracket. `interpolated` says if a bracket was split. */
function atLeast(g: Geo, minEmp: number, shareByBracket?: (key: string) => number): { firms: number; estb: number; interpolated: boolean } {
  let firms = 0, estb = 0, interpolated = false;
  for (const b of BRACKETS) {
    let f = 1;
    if (b.hi < minEmp) continue;
    if (b.lo < minEmp) { f = (b.hi + 1 - minEmp) / (b.hi + 1 - b.lo); interpolated = true; }
    const [nf, ne] = cell(g, b.key);
    const s = shareByBracket ? shareByBracket(b.key) : 1;
    firms += nf * f * s; estb += ne * f * s;
  }
  return { firms, estb, interpolated };
}

/**
 * Share of a size class in the chosen states, per bracket: the broad Census sector's ESTABLISHMENTS in those states / its establishments in the US
 * (NAICS 54 for law, accounting and consulting, NAICS 52 for financial advisory). Establishments, because every office sits in exactly one state,
 * so the states always add up to the US. (A firm that works in several states is counted once in each state's firm count, which would overcount.)
 */
function stateShare(proxy: "54" | "52", states: string[]): (key: string) => number {
  if (!states.length) return () => 1;
  return (key) => {
    const us = DATA[proxy]?.US?.b[key]?.[1] ?? 0;
    if (!us) return 0;
    const sum = states.reduce((a, s) => a + (DATA[proxy]?.[s]?.b[key]?.[1] ?? 0), 0);
    return Math.min(1, sum / us);
  };
}

/** Probability that a firm has at least N offices, if offices per firm follow a geometric spread with the Census average (establishments per firm). */
export function officeShare(avgOffices: number, minOffices: number): number {
  if (minOffices <= 1) return 1;
  const m = Math.max(1, avgOffices);
  if (m <= 1) return 0;
  return Math.pow(1 - 1 / m, minOffices - 1);
}

const money = (n: number) => (n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1e3)}K`);
export const fmtMoney = money;
const num = (n: number) => Math.round(n).toLocaleString("en-US");

export function sizeMarket(input: SizingInput, over: Partial<Assumptions> = {}): SizingResult {
  const A: Assumptions = { ...DEFAULT_ASSUMPTIONS, ...over, revenuePerEmployee: { ...DEFAULT_ASSUMPTIONS.revenuePerEmployee, ...(over.revenuePerEmployee ?? {}) } };
  const sectors = SECTORS.filter((s) => input.sectors.includes(s.id));
  const states = resolveStates(input.regions);
  const steps: SizeStep[] = [];
  const names = sectors.map((s) => s.short).join(", ") || "none selected";

  const baseline = sectors.map((s) => {
    const us = DATA[s.id].US;
    return { sector: s.id, label: s.label, total: us.total[0], atLeast20: atLeast(us, 20).firms, atLeast50: atLeast(us, 50).firms, atLeast100: atLeast(us, 100).firms };
  });

  // TAM: US employer firms with 20+ employees
  const tamFirms = sectors.reduce((a, s) => a + atLeast(DATA[s.id].US, 20).firms, 0);
  steps.push({ label: "US employer firms with 20+ employees", detail: `${names}. Smaller firms rarely buy this kind of software.`, kind: "census", firmsAfter: tamFirms });

  // SAM, sector by sector
  const eff: Record<string, number> = {};
  let afterHead = 0, afterRegion = 0, afterOffices = 0, afterWarehouse = 0;
  let blendedAvgOffices = 1, weight = 0, blendedSum = 0;
  for (const s of sectors) {
    const us = DATA[s.id].US;
    const rpe = A.revenuePerEmployee[s.id];
    const effMin = Math.max(20, input.minEmployees, input.minRevenueM > 0 ? Math.ceil((input.minRevenueM * 1e6) / rpe) : 0);
    eff[s.id] = effMin;
    const head = atLeast(us, effMin);
    const reg = atLeast(us, effMin, stateShare(s.proxy, states));
    afterHead += head.firms; afterRegion += reg.firms;
    if (reg.firms > 0) { blendedSum += (reg.estb / reg.firms) * reg.firms; weight += reg.firms; }
  }
  if (weight > 0) blendedAvgOffices = blendedSum / weight;
  const officeF = officeShare(blendedAvgOffices, input.minOffices);
  afterOffices = afterRegion * officeF;
  const whF = input.warehouse ? A.warehouseShare : 1;
  afterWarehouse = afterOffices * whF;

  const effList = sectors.map((s) => `${s.short} ${eff[s.id]}+`).join(", ");
  steps.push({ label: "Headcount and revenue floor", detail: `Firms with at least ${input.minEmployees || 20} employees${input.minRevenueM > 0 ? ` and about $${input.minRevenueM}M revenue (modelled at typical revenue per employee, so the effective floor is ${effList})` : ""}. Brackets are split evenly when the floor falls inside one.`, kind: input.minRevenueM > 0 ? "modeled" : "census", firmsAfter: afterHead });
  if (states.length) steps.push({ label: "Region", detail: `${input.regions.join(", ")} (${states.length} state${states.length === 1 ? "" : "s"}). Uses each state's share of Census offices (establishments) of firms this size in professional services (or finance).`, kind: "census", firmsAfter: afterRegion });
  if (input.minOffices > 1) steps.push({ label: `${input.minOffices}+ offices`, detail: `Modelled from the Census average of ${blendedAvgOffices.toFixed(2)} establishments per firm, assuming offices per firm are spread geometrically: about ${(officeF * 100).toFixed(1)}% qualify.`, kind: "modeled", firmsAfter: afterOffices });
  if (input.warehouse) steps.push({ label: "Has a cloud data warehouse", detail: `Modelled hypothesis: about ${(A.warehouseShare * 100).toFixed(0)}% of firms this size have a cloud data warehouse or modern data stack.`, kind: "modeled", firmsAfter: afterWarehouse });

  const tamF = Math.round(tamFirms);
  const samF = Math.min(tamF, Math.round(afterWarehouse));
  const reachable = Math.min(samF, Math.max(0, Math.round(A.reachCapacity)));
  const wins = reachable * Math.min(1, Math.max(0, A.winRate));
  steps.push({ label: "Reachable in 12-18 months", detail: `A small team can work about ${num(A.reachCapacity)} accounts through outbound, events and partners.`, kind: "modeled", firmsAfter: reachable });
  steps.push({ label: "Expected wins", detail: `${(A.winRate * 100).toFixed(1)}% win rate on worked accounts at ${money(A.acv)} per year.`, kind: "modeled", firmsAfter: wins });

  return {
    tam: { firms: tamF, potential: tamF * A.acv },
    sam: { firms: samF, potential: samF * A.acv },
    som: { firms: reachable, wins, potential: wins * A.acv },
    steps, baseline, effectiveMinEmployees: eff, statesUsed: states, assumptions: A,
  };
}

/* ---------------- mapping from the product's own industries ---------------- */
/** Maps ICP industry names (live Step 01) to Census sectors. Unmapped ones are reported so the card can say so. */
export function sectorsFromIndustries(items: { key: string; label: string }[]): { sectors: SectorId[]; unmapped: string[] } {
  const sectors = new Set<SectorId>(); const unmapped: string[] = [];
  for (const it of items) {
    if (it.key === "other") continue;
    const t = `${it.key} ${it.label}`.toLowerCase();
    if (/\b(legal|law|attorney|lawyer)/.test(t)) sectors.add("5411");
    else if (/account|tax|bookkeep|payroll|cpa|audit/.test(t)) sectors.add("5412");
    else if (/advis|consult|compliance|filing|regulat/.test(t)) sectors.add("5416");
    else if (/wealth|financ|securit|invest|broker/.test(t)) sectors.add("523");
    else unmapped.push(it.label);
  }
  return { sectors: [...sectors], unmapped };
}

/** Radii (out of 100) for three NESTED circles, area-scaled by firm count with floors so SOM stays visible and strictly inside SAM inside TAM. */
export function ringRadii(tam: number, sam: number, som: number): { tam: number; sam: number; som: number } {
  const R = 100;
  const area = (v: number) => (tam > 0 ? Math.sqrt(Math.max(0, v) / tam) * R : 0);
  const rSam = Math.min(R - 12, Math.max(34, area(sam)));
  const rSom = Math.min(rSam - 12, Math.max(14, area(som)));
  return { tam: R, sam: rSam, som: rSom };
}
