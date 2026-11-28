import { STARTER_COMPETITORS, CATEGORY_LABELS } from "../config/competitors-seed";
import type { Company } from "./ui-types";

/**
 * Demo Mode "Market & Competitors" for the legal sector, built only from static data held in the app:
 *   - the verified demo firms (what their own pages and press say), and
 *   - the starter competitor profiles in config/competitors-seed.ts (analyst hypotheses, shown as NOT verified).
 * No database, no network, no AI.
 */
export interface NarrativePart { id: 1 | 2 | 3 | 4; title: string; sentences: string[]; basedOn: { label: string; url?: string; unverified?: boolean }[] }

const LEGAL_RIVALS = ["Clio Grow / Lawmatics", "HubSpot Marketing Hub Enterprise", "ActiveCampaign / Mailchimp", "Hightouch", "GrowthLoop"];
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };

export function buildDemoNarrative(companies: Company[]): NarrativePart[] {
  const offices = companies.map((c) => c.estimatedLocations).filter((x): x is number => !!x);
  const withGrowth = companies.filter((c) => c.demo?.growth.length);
  const kinds = new Map<string, number>();
  for (const c of companies) for (const g of c.demo?.growth ?? []) kinds.set(g.kind, (kinds.get(g.kind) ?? 0) + 1);
  const tools = new Map<string, string[]>();
  for (const c of companies) for (const t of c.detectedTools) tools.set(t.split(" (")[0], [...(tools.get(t.split(" (")[0]) ?? []), c.name]);
  const rivals = STARTER_COMPETITORS.filter((r) => LEGAL_RIVALS.includes(r.name));
  const kindText = (k: string) => ({ office_opening: "office openings", lateral_hire: "lateral hires", merger: "mergers or combinations", practice_expansion: "practice expansions", award: "rankings or awards", other: "other announcements" }[k] ?? k);

  const p1: NarrativePart = {
    id: 1, title: "Sector narrative",
    sentences: companies.length ? [
      `Across the ${companies.length} verified law firms in this walkthrough, the number of offices ranges from ${Math.min(...offices)} to ${Math.max(...offices)} (middle value ${median(offices)}).`,
      `${withGrowth.length} of ${companies.length} published a growth announcement since mid-2025: ${[...kinds.entries()].filter(([k]) => k !== "award").map(([k, v]) => `${v} ${kindText(k)}`).join(", ") || "none"}.`,
      tools.size ? `Where public sources name the technology, the stack differs firm by firm: ${[...tools.keys()].join(", ")}.` : "Public sources rarely name a firm's technology, so the stack is unknown for most.",
      "More offices and more combinations mean more systems holding client records, which is the problem this product addresses.",
    ] : ["No firms match your current ICP filter."],
    basedOn: companies.slice(0, 6).flatMap((c) => c.demo?.sources.slice(0, 1).map((s) => ({ label: `${c.name}: ${s.title}`, url: s.url })) ?? []),
  };
  const p2: NarrativePart = {
    id: 2, title: "Rival landscape",
    sentences: rivals.map((r) => `${r.name} (${CATEGORY_LABELS[r.category] ?? r.category}): ${r.icp}`),
    basedOn: rivals.map((r) => ({ label: `${r.name}: starter profile`, unverified: true })),
  };
  const p3: NarrativePart = {
    id: 3, title: "Rival weaknesses",
    sentences: rivals.flatMap((r) => r.weak.slice(0, 1).map((w) => `${r.name}: ${w}.`)),
    basedOn: [{ label: "Analyst hypotheses from the starter profiles. Not yet backed by scraped reviews.", unverified: true }],
  };
  const wedge = rivals.find((r) => r.name.startsWith("Clio"))?.wedge ?? rivals[0]?.wedge ?? "";
  const p4: NarrativePart = {
    id: 4, title: "Whitespace and wedge",
    sentences: [
      wedge,
      "Position Sortment as the layer that activates the data a firm already holds in its warehouse, with partner sign-off kept, rather than another system to migrate into.",
    ].filter(Boolean),
    basedOn: [{ label: "Starter wedge text and the verified firm facts above", unverified: true }],
  };
  return [p1, p2, p3, p4];
}
