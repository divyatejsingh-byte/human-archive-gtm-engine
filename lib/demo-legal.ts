import raw from "./demo/legal-firms.json";
import places from "./demo/legal-office-places.json";
import { DEFAULT_CRITERIA, DEFAULT_ICP } from "../config/icp-rules";
import type { Company, DemoGrowth, DemoSource } from "./ui-types";

/**
 * Demo Mode: a fixed set of real US mid-market law firms. Every fact comes from the firm's own pages or credible press and carries the page
 * URL and a verbatim quote (checked by scripts/build-demo-data.ts). Anything we could not verify is left out and shown as unknown.
 * Scores follow the live ICP's eight criteria, using only these verified facts.
 */

interface Q { quote: string; url: string }
export interface RawFirm {
  name: string; domain: string; hq_city: string | null; hq_state: string | null; hq_country: string | null; hq_evidence?: Q | null;
  offices?: ({ count: number | null; cities?: string[] } & Q) | null;
  headcount?: ({ attorneys: number | null; total_staff: number | null } & Q) | null;
  revenue_usd_m?: ({ value: number; year?: number | string | null } & Q) | null;
  tech_signals?: ({ tool: string } & Q)[];
  marketing_team?: ({ roles_seen: string[] } & Q) | null;
  growth_signals?: ({ kind: string; headline: string; date: string | null } & Q)[];
  leader?: ({ name: string; title: string } & Q) | null;
  practice_areas?: string[] | { items?: string[]; areas?: string[]; url?: string };
  pages_visited?: { kind: string; url: string; title: string }[];
}

const crit = DEFAULT_CRITERIA;
const practiceList = (p: RawFirm["practice_areas"]): string[] => (Array.isArray(p) ? p : (p?.items ?? p?.areas ?? [])).filter((x): x is string => typeof x === "string");
const W = Object.fromEntries(DEFAULT_ICP.qualification_metrics.map((m) => [m.id, { name: m.name, max: m.weight }]));
const SUFFIX = /\s*,?\s*\b(LLP|LLC|PLLC|PLC|P\.C\.|PC|Co\.)\s*$/i;
export const shortName = (n: string) => n.replace(/\s*\([^)]*\)/g, "").replace(SUFFIX, "").replace(/\s*,\s*$/, "").trim();
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monYear = (d: string | null | undefined) => { const m = d?.match(/^(\d{4})-(\d{2})/); return m ? `${MON[Number(m[2]) - 1]} ${m[1]}` : null; };

const PLACES = places as unknown as Record<string, { city: string; state: string }[]>;
/** Office cities confirmed on the firm's own pages (scripts/verify-offices.ts). */
export const officePlacesOf = (f: Pick<RawFirm, "domain">) => (PLACES[f.domain] ?? []).map((p) => ({ city: p.city, state: p.state }));
/** Every state with a confirmed office, plus the headquarters state when a checked page states it. */
export const officeStatesOf = (f: Pick<RawFirm, "domain" | "hq_state" | "hq_evidence">) => [...new Set([...officePlacesOf(f).map((p) => p.state), ...(f.hq_evidence && f.hq_state ? [f.hq_state] : [])])];

export function scoreFirm(f: RawFirm) {
  const m: { id: string; name: string; points: number; max: number; reason: string }[] = [];
  const add = (id: string, points: number, reason: string) => m.push({ id, name: W[id].name, max: W[id].max, points: Math.max(0, Math.min(W[id].max, Math.round(points))), reason });
  add("industry_fit", W.industry_fit.max, "A law firm: the core business is a target industry.");
  add("geography_fit", f.hq_country === "US" ? W.geography_fit.max : 0, f.hq_country !== "US" ? "Not headquartered in a target geography." : f.hq_evidence ? `Headquartered in ${[f.hq_city, f.hq_state].filter(Boolean).join(", ")} (United States), per a checked source.` : "Offices are listed in US cities. No checked page states a headquarters city.");
  const staff = f.headcount?.total_staff ?? null, atty = f.headcount?.attorneys ?? null;
  const n = staff ?? atty;
  if (n == null) add("headcount_in_range", W.headcount_in_range.max * 0.4, "Headcount not stated on a source we could check (about 40%).");
  else { const ok = n >= crit.min_employees && (crit.max_employees <= 0 || n <= crit.max_employees); add("headcount_in_range", ok ? W.headcount_in_range.max : 0, `${n.toLocaleString("en-US")} ${staff != null ? "total staff" : "attorneys"} stated by the firm; allowed range is ${crit.min_employees}-${crit.max_employees}.`); }
  const rev = f.revenue_usd_m?.value ?? null;
  if (rev == null) add("revenue_in_range", W.revenue_in_range.max * 0.35, "Revenue not published on a source we could check (about 35%).");
  else add("revenue_in_range", rev > crit.min_revenue_usd_m && (crit.max_revenue_usd_m <= 0 || rev < crit.max_revenue_usd_m) ? W.revenue_in_range.max : 0, `Published revenue about $${Math.round(rev)}M${f.revenue_usd_m?.year ? ` (${f.revenue_usd_m.year})` : ""}.`);
  const off = f.offices?.count ?? null;
  add("multi_location", off == null ? 0 : off >= crit.min_locations ? W.multi_location.max : off === crit.min_locations - 1 ? W.multi_location.max / 2 : 0, off == null ? "Office count not found." : `${off} offices listed by the firm.`);
  const roles = f.marketing_team?.roles_seen ?? [];
  if (!f.marketing_team) add("lean_marketing", W.lean_marketing.max * 0.4, "No marketing-team signal on the pages we checked (about 40%).");
  else if (!roles.length) add("lean_marketing", W.lean_marketing.max * 0.4, "A marketing team is mentioned but its size is not stated (about 40%).");
  else add("lean_marketing", roles.length <= crit.max_marketing_team_size ? W.lean_marketing.max : 0, `${roles.length} marketing or business-development role${roles.length === 1 ? "" : "s"} seen: ${roles.slice(0, 3).join("; ")}${roles.length > 3 ? "…" : ""}.`);
  const tools = f.tech_signals ?? [];
  const watched = tools.find((t) => crit.legacy_tools_watched.some((w) => t.tool.toLowerCase().includes(w.toLowerCase())));
  add("legacy_tool_detected", watched ? W.legacy_tool_detected.max : tools.length ? W.legacy_tool_detected.max * 0.4 : 0, watched ? `${watched.tool} named in a public source.` : tools.length ? `${tools[0].tool} named in a public source (not on the watched list).` : "No technology signal in public sources (absence of evidence, not proof).");
  const g = (f.growth_signals ?? []).find((x) => ["office_opening", "merger"].includes(x.kind)) ?? (f.growth_signals ?? []).find((x) => ["lateral_hire", "practice_expansion"].includes(x.kind));
  add("growth_or_ma_signal", !g ? 0 : ["office_opening", "merger"].includes(g.kind) ? W.growth_or_ma_signal.max : W.growth_or_ma_signal.max * 0.6, g ? `${g.headline}${g.date ? ` (${g.date})` : ""}.` : "No recent growth signal found.");
  const total = m.reduce((a, x) => a + x.points, 0);
  return { metrics: m, total };
}

/** The four-part email, written only from the firm's verified facts. */
export function composeDemoDraft(f: RawFirm, sender = "Alex"): { subject: string; body: string } {
  const short = shortName(f.name);
  const first = f.leader?.name?.trim().split(/\s+/)[0];
  const g = f.growth_signals?.[0];
  const off = f.offices?.count ?? null;
  const hook = g ? `I came across this news: "${g.headline.replace(/[.\s]+$/, "")}".` : off && off > 1 ? `I noticed ${short} serves clients from ${off} offices.` : `I have been reading about ${short}.`;
  const peer = off && off > 1
    ? `With ${off} offices, ${short} is the kind of firm where client and matter records often sit in separate systems, which makes cross-practice follow-up slow without a data engineer.`
    : `Mid-market firms often keep client and matter records in separate systems, which makes cross-practice follow-up slow without a data engineer.`;
  const value = `Sortment activates the client data already in your warehouse without SQL bottlenecks, and nothing goes out without partner sign-off.`;
  const cta = `Would a 15-minute diagnostic conversation next week be useful?`;
  return {
    subject: off && off > 1 ? `${short}: one client view across ${off} offices` : `${short}: using the client data you already hold`,
    body: `${first ? `Hi ${first},` : "Hi there,"}\n\n${hook} ${peer}\n\n${value}\n\n${cta}\n\n${sender}`,
  };
}

export function buildDemoCompanies(rows: RawFirm[] = raw as unknown as RawFirm[]): Company[] {
  return rows.map((f, idx) => {
    const { metrics, total } = scoreFirm(f);
    const threshold = DEFAULT_ICP.pass_threshold;
    const shortlisted = total >= threshold;
    const growth: DemoGrowth[] = (f.growth_signals ?? []).map((g) => ({ kind: g.kind, headline: g.headline, date: g.date, quote: g.quote, url: g.url }));
    const sources: DemoSource[] = [];
    const src = (kind: string, title: string, q?: Q | null) => { if (q?.url && q.quote) sources.push({ kind, title, url: q.url, quote: q.quote }); };
    for (const g of f.growth_signals ?? []) src("newsroom", g.headline, g);
    if (f.hq_city) src("press", `Headquarters: ${[f.hq_city, f.hq_state].filter(Boolean).join(", ")}`, f.hq_evidence);
    src("offices", `${shortName(f.name)} offices`, f.offices);
    src("about", `${shortName(f.name)} about the firm`, f.headcount);
    src("press", "Published revenue", f.revenue_usd_m);
    for (const t of f.tech_signals ?? []) src("careers", `Technology signal: ${t.tool}`, t);
    src("careers", "Marketing and business-development roles", f.marketing_team);
    src("leadership", f.leader ? `${f.leader.name}, ${f.leader.title}` : "Leadership", f.leader);
    const top = growth[0];
    const draft = composeDemoDraft(f);
    const off = f.offices?.count ?? null;
    const staff = f.headcount?.total_staff ?? f.headcount?.attorneys ?? null;
    return {
      id: `demo-${f.domain}`, name: shortName(f.name), domain: f.domain, vertical: "legal", estimatedLocations: off,
      headcountBand: staff ? `${staff}` : null, marketingTeamSize: f.marketing_team ? `${f.marketing_team.roles_seen.length}` : null,
      detectedTools: (f.tech_signals ?? []).map((t) => t.tool),
      newsHook: top ? `${monYear(top.date) ? `${monYear(top.date)} - ` : ""}${top.headline} (${top.url})` : null,
      icpScore: total, shortlistStatus: shortlisted ? "shortlisted" : "rejected",
      rationale: `Verified demo record. ${metrics.filter((m) => m.points === m.max).length} of ${metrics.length} criteria fully met.`, rejected: false,
      scoreBreakdown: { metrics, disqualifiers: [], threshold }, painSignals: [], hunterEnrichedAt: null, analyzedAt: "2026-11-28T00:00:00.000Z",
      hqCountry: f.hq_country ?? "US", employeeCount: staff, revenueUsdM: f.revenue_usd_m?.value ?? null, revenueBasis: f.revenue_usd_m ? "estimated" : null,
      grounded: null, hasDataWarehouse: null, dataWarehouseNote: null, source: "demo", customContext: null, manuallyQualified: false, sectorKey: null,
      stage: shortlisted ? "qualified" : "scraped", conversionNote: null, estimatedDealValue: null, contactedAt: null, convertedAt: null,
      snapshots: sources.map((s, i) => ({ id: `demo-${idx}-${i}`, url: s.url, kind: s.kind, scrapedAt: "2026-11-28T00:00:00.000Z", locationCount: null, openRoles: null, excerpt: s.quote })),
      contacts: f.leader ? [{ id: `demo-c-${idx}`, name: f.leader.name, role: f.leader.title, email: "", verificationStatus: "unknown", confidence: null, source: "firm leadership page", isPrimary: true }] : [],
      draft: { subject: draft.subject, body: draft.body, industryAngle: "Legal: use the client data already held, partners stay in control", competitorUsed: null, clientHook: top ? top.headline : off ? `${off} offices` : null, evidenceUrls: [...new Set([top?.url, f.offices?.url].filter(Boolean) as string[])], source: "demo", humanVerified: false, queued: false, sentAt: null, sendMode: null },
      demo: { officePlaces: officePlacesOf(f), officeStates: officeStatesOf(f), hq: f.hq_evidence ? [f.hq_city, f.hq_state].filter(Boolean).join(", ") : "", sources, growth, practiceAreas: practiceList(f.practice_areas) },
    } satisfies Company;
  });
}
