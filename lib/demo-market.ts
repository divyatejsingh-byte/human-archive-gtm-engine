import rivalsRaw from "./demo/market-rivals.json";
import susb from "./data/susb-2021.json";
import { BRACKETS, sizeMarket, fmtMoney, type SectorId } from "./us-market-sizing";
import { hasFilters, type DemoFilters } from "./demo-icp";
import type { Company } from "./ui-types";

/**
 * Demo Mode "Market & Competitors": three sectors, each told in four parts:
 *   1 Market overview  2 Active ICP recap  3 Competitors and where they leave gaps  4 How Sortment is different
 * Built only from (a) the US Census SUSB 2021 table, (b) the 12 verified sample firms, and (c) rival facts that were each checked against the
 * rival's OWN page (lib/demo/market-rivals.json, verified by scripts/build-demo-data.ts). A statement about a rival is shown only when the
 * verified quote it depends on survived that check. Static and offline: no network, no database, no AI.
 */
export type DemoSector = "legal" | "tax_accounting" | "advisory_compliance";
export const DEMO_SECTORS: { id: DemoSector; label: string; naics: SectorId; naicsNote: string }[] = [
  { id: "legal", label: "Legal Services", naics: "5411", naicsNote: "NAICS 5411, Legal Services (the demo beachhead)" },
  { id: "tax_accounting", label: "Tax & Accounting", naics: "5412", naicsNote: "NAICS 5412, Accounting, Tax Preparation, Bookkeeping & Payroll" },
  { id: "advisory_compliance", label: "Corporate Advisory & Compliance", naics: "5416", naicsNote: "NAICS 5416, Management, Scientific & Technical Consulting (the Census does not break out compliance filing on its own)" },
];

interface Q { quote: string; url: string }
interface RawRival { name: string; domain: string; category: string; sector: string | null; note: string | null; extra_quotes: (Q & { fact?: string })[]; [k: string]: unknown }
const FACT_KEYS = ["positioning", "data_in", "modeling", "sends_messages", "ai", "governance", "target_customer", "legal_focus", "sector_focus", "owner_or_status"] as const;
type FactKey = (typeof FACT_KEYS)[number];
const RIVALS = rivalsRaw as unknown as RawRival[];

export interface SourceLink { label: string; url: string; quote: string }
export interface RivalView { id: string; name: string; domain: string; kindLabel: string; says: SourceLink[]; strengths: string[]; gaps: { text: string; source: SourceLink }[] }
export interface MarketPart { id: 1 | 2 | 3 | 4; title: string; lead: string; bullets: { text: string; source?: SourceLink }[]; rivals?: RivalView[]; stats?: { label: string; value: string; hint?: string }[] }

const fact = (r: RawRival, k: FactKey): Q | null => (r[k] as Q | null) ?? null;
const extra = (r: RawRival, k: string, includes: string): Q | null => r.extra_quotes.find((e) => e.fact === k && e.quote.toLowerCase().includes(includes.toLowerCase())) ?? null;
const link = (label: string, q: Q | null): SourceLink | null => (q ? { label, url: q.url, quote: q.quote } : null);
const pick = (name: string, sector: string | null = null) => RIVALS.find((r) => r.name === name && r.sector === sector);

/** Display names for the kinds of rival. */
const KIND: Record<string, string> = { reverse_etl_cdp: "Reverse-ETL / composable CDP", vertical_practice_saas: "Practice software for the profession", crm: "CRM", relational_outbound: "Relationship outreach", smb_email: "Small-business email", enterprise_martech: "Enterprise marketing cloud", warehouse_native: "Warehouse-native marketing", engagement_platform: "Customer engagement platform" };

/** What each rival's own pages say, and where that leaves a gap for a mid-sized firm. Every line names the verified quote it rests on; a line whose quote was dropped is not shown. */
interface Copy { says: [FactKey, string][]; strengths?: (r: RawRival) => (string | null)[]; gaps: (r: RawRival) => ({ text: string; source: SourceLink | null } | null)[] }
const COPY: Record<string, Copy> = {
  Hightouch: {
    says: [["positioning", "Positioning"], ["sends_messages", "Sends messages itself"], ["modeling", "Audiences"], ["governance", "Approvals"]],
    strengths: (r) => [fact(r, "sends_messages") && "Can send email, SMS, push and in-app messages itself", fact(r, "modeling") && "Builds audiences from warehouse data without SQL", fact(r, "ai") && "An agent drafts audiences from a plain-language request", fact(r, "governance") && "Has an optional approval step before a campaign is sent"],
    gaps: (r) => [
      { text: "Approvals are off by default and set per resource, so sign-off is something a team must switch on.", source: link("Hightouch docs: approvals", extra(r, "governance", "off by default")) },
      { text: "Its data models are created in a SQL editor or a table selector, so the warehouse side is set up by someone comfortable with SQL or tables.", source: link("Hightouch docs: models", extra(r, "modeling", "SQL editor")) },
    ],
  },
  Census: {
    says: [["positioning", "Positioning"], ["modeling", "Datasets"], ["sends_messages", "Delivery"], ["owner_or_status", "Ownership"]],
    gaps: (r) => [
      { text: "Datasets start from warehouse tables, views or custom SQL.", source: link("Fivetran Activations (Census): datasets", fact(r, "modeling")) },
      { text: "It syncs customer data to marketing platforms, so a separate tool still does the sending.", source: link("Fivetran Activations (Census): what it does", fact(r, "sends_messages")) },
      { text: "Its no-SQL segment builder (Audience Hub) is available on Enterprise plans.", source: link("Fivetran Activations (Census): Audience Hub", extra(r, "target_customer", "Enterprise plans")) },
    ],
  },
  Clio: {
    says: [["positioning", "Positioning"], ["data_in", "Where the data lives"], ["sends_messages", "Messaging"], ["ai", "AI"]],
    strengths: (r) => [fact(r, "ai") && "AI client acquisition screens leads and books consultations", fact(r, "governance") && "Your team reviews consequential work before a firm decides"],
    gaps: (r) => [
      { text: "Its CRM works on the contact records, lead sources and pipeline held in Clio itself.", source: link("Clio Grow: CRM", fact(r, "data_in")) },
      { text: "Its own example campaigns are simple: birthday greetings, event invitations and firm updates by email.", source: link("Clio Grow: messaging", fact(r, "sends_messages")) },
    ],
  },
  Lawmatics: {
    says: [["positioning", "Positioning"], ["data_in", "Where the data lives"], ["ai", "AI"], ["governance", "Approvals"]],
    strengths: (r) => [fact(r, "ai") && "Copilot answers questions in plain English", fact(r, "governance") && "Copilot shows a preview and waits for approval", fact(r, "modeling") && "Audience segmentation by stage, practice area or behaviour"],
    gaps: (r) => [
      { text: "It keeps the touchpoints it records in its own CRM; matters from other tools arrive through a sync, such as the one to Clio.", source: link("Lawmatics: CRM", fact(r, "data_in")) },
    ],
  },
  "HubSpot": {
    says: [["positioning", "Positioning"], ["modeling", "Segments"], ["ai", "AI"], ["target_customer", "Who it is for"]],
    strengths: (r) => [fact(r, "ai") && "AI-generated segments from natural-language prompts (Breeze Assistant)", extra(r, "data_in", "data warehouses") && "Can connect data warehouses and storage platforms"],
    gaps: (r) => [
      { text: "Its segments and emails run on records in the HubSpot CRM; the warehouse connection is a separate capability.", source: link("HubSpot: CRM data", fact(r, "data_in")) },
      { text: "The solutions menu leads with startups and small businesses.", source: link("HubSpot: solutions", fact(r, "target_customer")) },
    ],
  },
  Levitate: {
    says: [["positioning", "Positioning"], ["data_in", "Where the data comes from"], ["governance", "Approvals"], ["target_customer", "Who it is for"]],
    strengths: (r) => [fact(r, "governance") && "AI-drafted emails stay drafts until you approve them", fact(r, "ai") && "Plain-language requests such as finding clients who have not heard from you"],
    gaps: (r) => [
      { text: "It brings matters in from practice-management tools (Clio, MyCase, PracticePanther) and describes itself as relationship intelligence for small businesses.", source: link("Levitate: Matter Boards", fact(r, "data_in")) },
    ],
  },
  Karbon: {
    says: [["positioning", "Positioning"], ["data_in", "Where the data lives"], ["ai", "AI"], ["governance", "Approvals"]],
    strengths: (r) => [fact(r, "ai") && "AI helps draft and refine client emails", fact(r, "governance") && "Agent workflows wait for your team to approve, edit or reject by default"],
    gaps: (r) => [{ text: "Client data comes in by export, formatting and bulk import, so it works from what lives in Karbon.", source: link("Karbon: implementation", fact(r, "data_in")) }],
  },
  Canopy: {
    says: [["positioning", "Positioning"], ["modeling", "Segments"], ["sends_messages", "Messaging"], ["governance", "Approvals"]],
    strengths: (r) => [fact(r, "ai") && "Coworker is an AI assistant you describe tasks to in plain language", fact(r, "governance") && "Asks before it drafts, changes records or sends"],
    gaps: (r) => [{ text: "Bulk email goes to clients picked with tag filters, for reminders, tax updates and newsletters.", source: link("Canopy help: bulk email", fact(r, "sends_messages")) }],
  },
  Mailchimp: {
    says: [["positioning", "Positioning"], ["data_in", "Where the data comes from"], ["sector_focus", "Professional services"], ["target_customer", "Who it is for"]],
    gaps: (r) => [
      { text: "Contacts arrive from a connected app, a CSV upload or a pasted spreadsheet.", source: link("Mailchimp: importing contacts", fact(r, "data_in")) },
      { text: "It describes itself as a tool for small businesses.", source: link("Mailchimp: about", fact(r, "target_customer")) },
    ],
  },
  "Financial Cents": {
    says: [["positioning", "Positioning"], ["data_in", "Where the data comes from"], ["ai", "AI"], ["governance", "Approvals"]],
    strengths: (r) => [fact(r, "ai") && "AI drafts client emails", fact(r, "governance") && "Your firm decides whether each agent acts automatically or waits for approval"],
    gaps: (r) => [{ text: "It is built for small and growing firms and syncs with QuickBooks Online.", source: link("Financial Cents: who it is for", fact(r, "target_customer")) }],
  },
  Salesforce: {
    says: [["positioning", "Positioning"], ["data_in", "Where the data lives"], ["modeling", "Audiences"], ["sends_messages", "Sending"]],
    strengths: (r) => [fact(r, "data_in") && "Reads Snowflake, BigQuery and Databricks data without moving it", fact(r, "modeling") && "Turns a prompt into segment attributes with no SQL"],
    gaps: (r) => [{ text: "Its pages describe goals and guardrails the marketer sets, with the Campaign Agent deciding what to send. We found no page promising a person signs off on every send.", source: link("Salesforce Marketing Cloud: Campaign Agent", fact(r, "sends_messages")) }],
  },
  GrowthLoop: {
    says: [["positioning", "Positioning"], ["data_in", "Where the data lives"], ["ai", "AI"], ["governance", "Approvals"]],
    strengths: (r) => [fact(r, "modeling") && "No-code audiences built on your data cloud", fact(r, "ai") && "Audiences from natural-language prompts", fact(r, "governance") && "Approvals on each agent's suggestions"],
    gaps: (r) => [{ text: "It says the world's leading enterprises trust it.", source: link("GrowthLoop: who it is for", fact(r, "target_customer")) }],
  },
  Braze: {
    says: [["positioning", "Positioning"], ["modeling", "Audiences"], ["ai", "AI"], ["governance", "Approvals"]],
    gaps: (r) => [{ text: "Audiences use 100+ filters or a flexible SQL composer, with plain-text prompts as another way in.", source: link("Braze: segmentation", fact(r, "modeling")) }],
  },
};

const rivalView = (r: RawRival): RivalView | null => {
  const copy = COPY[r.name];
  if (!copy) return null;
  const says: SourceLink[] = copy.says.map(([k, label]) => link(label, fact(r, k))).filter(Boolean) as SourceLink[];
  const strengths = (copy.strengths?.(r) ?? []).filter(Boolean) as string[];
  const gaps = copy.gaps(r).filter((g): g is { text: string; source: SourceLink } => !!g && !!g.source);
  return { id: `${r.name}-${r.sector ?? "all"}`.toLowerCase().replace(/[^a-z0-9]+/g, "-"), name: r.name, domain: r.domain, kindLabel: KIND[r.category] ?? r.category, says, strengths, gaps };
};
const sectorRivals = (s: DemoSector): RawRival[] => {
  const names: [string, string | null][] = s === "legal"
    ? [["Hightouch", null], ["Census", null], ["Clio", null], ["Lawmatics", null], ["HubSpot", null], ["Levitate", null]]
    : s === "tax_accounting"
      ? [["Hightouch", null], ["Census", null], ["Karbon", "tax_accounting"], ["Canopy", "tax_accounting"], ["Financial Cents", "tax_accounting"], ["Mailchimp", "tax_accounting"]]
      : [["Hightouch", null], ["Census", null], ["Salesforce", "advisory_compliance"], ["GrowthLoop", "advisory_compliance"], ["Braze", "advisory_compliance"], ["HubSpot", "advisory_compliance"]];
  return names.map(([n, sec]) => pick(n, sec)).filter(Boolean) as RawRival[];
};
/** The rivals shown for a sector, with only the statements that rest on a verified quote. */
export const rivalsFor = (s: DemoSector): RivalView[] => sectorRivals(s).map(rivalView).filter((x): x is RivalView => !!x && x.says.length > 0);

/* ---------------- Census numbers ---------------- */
type Geo = { total: [number, number]; b: Record<string, [number, number]> };
const DATA = (susb as unknown as { data: Record<string, { US: Geo }> }).data;
const census = (naics: SectorId) => {
  const us = DATA[naics].US;
  const at = (min: number) => BRACKETS.filter((b) => b.lo >= min).reduce((a, b) => ({ f: a.f + (us.b[b.key]?.[0] ?? 0), e: a.e + (us.b[b.key]?.[1] ?? 0) }), { f: 0, e: 0 });
  const a20 = at(20), a50 = at(50), a100 = at(100);
  return { total: us.total[0], a20: a20.f, a50: a50.f, a100: a100.f, officesPer50: a50.f ? a50.e / a50.f : 1, officesPer100: a100.f ? a100.e / a100.f : 1 };
};
const n = (x: number) => Math.round(x).toLocaleString("en-US");

/* ---------------- the four parts ---------------- */
export function buildSectorNarrative(sector: DemoSector, ctx: { companies: Company[]; allFirms: Company[]; filters: DemoFilters }): MarketPart[] {
  const meta = DEMO_SECTORS.find((s) => s.id === sector)!;
  const c = census(meta.naics);
  const rivals = rivalsFor(sector);
  const withAi = sectorRivals(sector).filter((r) => !!fact(r, "ai")).length;
  const src = "US Census Bureau, Statistics of U.S. Businesses 2021";
  const censusLink: SourceLink = { label: src, url: "https://www2.census.gov/programs-surveys/susb/datasets/2021/us_state_naics_detailedsizes_2021.txt", quote: `${meta.naicsNote}: ${n(c.total)} employer firms` };

  const sample = sector === "legal" ? ctx.allFirms : [];
  const offices = sample.map((f) => f.estimatedLocations).filter((x): x is number => !!x).sort((a, b) => a - b);
  const grew = sample.filter((f) => f.demo?.growth.length).length;
  const p1: MarketPart = {
    id: 1, title: "Market overview", lead: `${meta.label} in the United States, from the Census.`,
    stats: [
      { label: "US employer firms", value: n(c.total), hint: "all sizes" },
      { label: "With 20+ employees", value: n(c.a20) },
      { label: "With 50+ employees", value: n(c.a50) },
      { label: "With 100+ employees", value: n(c.a100) },
    ],
    bullets: [
      { text: `${n(c.a50)} of ${n(c.total)} firms (${((c.a50 / c.total) * 100).toFixed(1)}%) have 50 or more employees. Those are the firms big enough to run campaigns across offices.`, source: censusLink },
      { text: `Firms with 100+ employees average ${c.officesPer100.toFixed(1)} offices (establishments) each, against ${c.officesPer50.toFixed(1)} for the 50+ group, so client data tends to sit in more places as firms grow.`, source: censusLink },
      ...(sample.length ? [{ text: `Across the ${sample.length} verified sample firms, offices range from ${offices[0]} to ${offices[offices.length - 1]} (middle value ${offices[Math.floor(offices.length / 2)]}), and ${grew} announced growth since mid-2025 (office openings, combinations or lateral hires). Each fact in the Pipeline step links to the firm's own page.` }] : [{ text: "This sector has no sample firms in the demo, so the numbers above are the Census market itself." }]),
      ...(withAi ? [{ text: `${withAi} of the ${rivals.length} rivals below now describe an AI or plain-language way to build audiences or drafts, so a plain-language interface alone no longer sets a product apart.` }] : []),
    ],
  };

  const filters = ctx.filters;
  const sizing = sizeMarket({ sectors: [meta.naics], minEmployees: filters.minStaff ?? 50, minRevenueM: filters.minRevenueM ?? 20, regions: filters.regions, minOffices: filters.minOffices ?? 0, warehouse: filters.warehouse });
  const active: string[] = [];
  if (filters.minOffices != null) active.push(`${filters.minOffices}+ offices`);
  if (filters.minStaff != null) active.push(`${n(filters.minStaff)}+ people`);
  if (filters.minRevenueM != null) active.push(`revenue over $${filters.minRevenueM}M`);
  if (filters.regions.length) active.push(`offices in ${filters.regions.join(", ")}`);
  if (filters.requireGrowth) active.push("a recent growth signal");
  if (filters.warehouse) active.push("a cloud data warehouse");
  for (const t of filters.tools) active.push(`names ${t.split(" (")[0]}`);
  for (const x of filters.exclude) active.push(`not ${x.split(" ")[0]}`);
  const p2: MarketPart = {
    id: 2, title: "Active ICP recap", lead: "Your audience rules from Step 01, applied to this sector.",
    stats: [
      { label: "US TAM", value: n(sizing.tam.firms), hint: `${fmtMoney(sizing.tam.potential)} a year` },
      { label: "US SAM", value: n(sizing.sam.firms), hint: `${fmtMoney(sizing.sam.potential)} a year` },
      { label: "12-18 month SOM", value: n(sizing.som.firms), hint: `${fmtMoney(sizing.som.potential)} expected` },
    ],
    bullets: [
      { text: `Baseline: ${meta.label} firms in the United States with ${n(filters.minStaff ?? 50)}+ people and over $${filters.minRevenueM ?? 20}M in revenue.` },
      { text: active.length ? `Narrowed by your choices: ${active.join(", ")}.` : "No extra filters yet. Type one in Step 01 (for example \"15+ offices in the Midwest\") and these numbers move." },
      ...(sector === "legal" ? [{ text: `${ctx.companies.length} of the ${ctx.allFirms.length} sample firms match your current rules${hasFilters(filters) ? "" : " (no filters applied)"}.` }] : []),
      { text: "Firm counts are Census figures; dollars use the contract value and win rate on the Step 01 card, which are modeled assumptions." },
    ],
  };

  const p3: MarketPart = {
    id: 3, title: "Competitors & weaknesses in this sector",
    lead: "What each rival's own pages say, and where that leaves a gap for a mid-sized firm. Every line links to the page it comes from.",
    bullets: [], rivals,
  };

  const lines: { text: string; source?: SourceLink }[] = [
    { text: "Sortment is one layer for a mid-sized firm with a small marketing team: it works on the data already in the firm's warehouse without copying it, lets anyone ask for an audience in plain English (Analytics AI), and holds every message for a partner's sign-off before it goes out." },
  ];
  const byName = (nm: string) => rivals.find((r) => r.name === nm);
  const cen = pick("Census"), ht = pick("Hightouch");
  if (byName("Census") && cen) lines.push({ text: "Against Census (now Fivetran Activations), which starts from warehouse tables or SQL and syncs to other marketing platforms for sending, Sortment keeps audience building, sending and sign-off in one place.", source: link("Fivetran Activations (Census): what it does", fact(cen, "sends_messages")) ?? undefined });
  if (byName("Hightouch") && ht) lines.push({ text: "Against Hightouch, be precise: Hightouch can send messages itself, build audiences without SQL and offer approvals. The difference is defaults and audience. Sortment makes sign-off mandatory, where Hightouch's approvals are off by default, and is aimed at firms without a data team.", source: link("Hightouch docs: approvals", extra(ht, "governance", "off by default")) ?? undefined });
  if (sector === "legal") {
    const lm = pick("Lawmatics"), cl = pick("Clio"), lv = pick("Levitate"), hs = pick("HubSpot");
    if (lm && cl) lines.push({ text: "Against practice software such as Clio and Lawmatics, whose CRMs work on the records inside them, Sortment works from the warehouse, where data from several systems and offices has already come together. Lawmatics' Copilot also waits for approval, so approval alone is not the difference.", source: link("Lawmatics: CRM", fact(lm, "data_in")) ?? undefined });
    if (lv) lines.push({ text: "Against Levitate, which drafts emails you approve and pulls matters from practice-management tools, Sortment starts from the firm's whole warehouse, across practice areas and offices.", source: link("Levitate: Matter Boards", fact(lv, "data_in")) ?? undefined });
    if (hs) lines.push({ text: "Against HubSpot, whose segments run on its CRM records, Sortment starts from the warehouse a firm already has.", source: link("HubSpot: CRM data", fact(hs, "data_in")) ?? undefined });
  } else if (sector === "tax_accounting") {
    const kb = pick("Karbon", "tax_accounting"), mc = pick("Mailchimp", "tax_accounting");
    if (kb) lines.push({ text: "Against practice software such as Karbon, Canopy and Financial Cents, which work from the client data inside them (Karbon imports it in), Sortment works from the warehouse across offices and systems. Karbon's agent workflows also wait for approval by default.", source: link("Karbon: implementation", fact(kb, "data_in")) ?? undefined });
    if (mc) lines.push({ text: "Against Mailchimp, where contacts come in from apps, CSV files or spreadsheets, Sortment uses the data already modelled in the firm's warehouse.", source: link("Mailchimp: importing contacts", fact(mc, "data_in")) ?? undefined });
  } else {
    const sf = pick("Salesforce", "advisory_compliance"), gl = pick("GrowthLoop", "advisory_compliance");
    if (sf) lines.push({ text: "Salesforce already reads Snowflake, BigQuery and Databricks data without moving it and builds segments with no SQL, so those two points do not separate Sortment from it. The page we checked does not promise a person signs off on each send.", source: link("Salesforce Marketing Cloud: Campaign Agent", fact(sf, "sends_messages")) ?? undefined });
    if (gl) lines.push({ text: "GrowthLoop is the closest in architecture (warehouse-based, no-code audiences, approvals on agent suggestions) and says the world's leading enterprises trust it; Sortment is built for mid-market firms with one to four marketers.", source: link("GrowthLoop: who it is for", fact(gl, "target_customer")) ?? undefined });
  }
  lines.push({ text: "These are Sortment's own claims about its design, set against what each rival says about itself. Rival statements link to the rival's page; anything we could not find on a page is not claimed." });
  const p4: MarketPart = { id: 4, title: "Sortment's differentiation", lead: "Where Sortment is different, and where rivals already do the same.", bullets: lines };
  return [p1, p2, p3, p4];
}
