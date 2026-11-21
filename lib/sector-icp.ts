import { db, parseJSON } from "./db";
import { ActiveIcp, getIcp, IcpCriteria, normalizeCriteria } from "./icp";
import { NICHES, Niche } from "../config/industry-map";

export const nicheByKey = (key: string): Niche | undefined => NICHES.find((n) => n.key === key);

const money = (m: number) => (m >= 1000 ? `$${m / 1000} billion` : `$${m} million`);

/**
 * The current ICP with ONE thing swapped: the industry. Everything else (metrics, weights, threshold, titles) is inherited,
 * and the numeric rules (revenue, employees, country) can be overridden for this search only.
 */
export function buildSectorIcp(base: ActiveIcp, niche: Niche, criteria: IcpCriteria): ActiveIcp {
  const c = normalizeCriteria(criteria);
  const where = c.country === "US" ? "the United States" : c.country;
  const metrics = base.qualification_metrics.map((m) => {
    if (m.id === "industry_fit")
      return { ...m, name: `Industry fit (${niche.label})`, description: `Is it a company, agency or startup operating in ${niche.label}?`,
        evaluation_hint: `Full points for a firm whose core business is ${niche.label}. About half for a clearly adjacent business. Zero otherwise.` };
    if (m.id === "revenue")
      return { ...m, name: `Revenue over ${money(c.min_revenue_usd_m)}`, description: `More than US$${c.min_revenue_usd_m} million in annual revenue.`,
        evaluation_hint: `Full points if revenue is stated or reliably reported above $${c.min_revenue_usd_m}M. If unknown, infer cautiously from headcount (about $150k-$250k per employee), say it is an estimate, and award at most 60% of the weight; about 35% if nothing supports an estimate. Zero if confirmed at or below $${c.min_revenue_usd_m}M.` };
    if (m.id === "headcount")
      return { ...m, name: `At least ${c.min_employees} employees`, description: `${c.min_employees} or more employees.`,
        evaluation_hint: `Full points at ${c.min_employees}+ employees. Zero if confirmed under ${c.min_employees}. About 40% if unknown, and say so.` };
    if (m.id === "us_based")
      return { ...m, name: `Based in ${c.country === "US" ? "the USA" : c.country}`, description: `Headquartered in ${where}.`,
        evaluation_hint: `Full points if headquartered in ${where}. Zero if headquartered elsewhere. About 50% if unknown, and say so.` };
    return m;
  });
  return {
    ...base,
    criteria: c,
    sector: { key: niche.key, label: niche.label, match: niche.match },
    target_verticals: [
      { key: niche.key, label: niche.label, industry_context_prompt: niche.why },
      { key: "other", label: "Other", industry_context_prompt: "Lifecycle outreach built on the customer data they already have, with zero migration." },
    ],
    qualification_metrics: metrics,
    disqualifiers: [
      `Not a ${niche.label} business`,
      `Headquartered outside ${where}`,
      `Confirmed fewer than ${c.min_employees} employees`,
      `Confirmed annual revenue below ${money(c.min_revenue_usd_m)}`,
    ],
  };
}

/** The ICP a given industry search was run with (reads the stored criteria, so edits apply on the next re-score). */
export async function getSectorIcp(nicheKey: string): Promise<ActiveIcp> {
  const niche = nicheByKey(nicheKey);
  if (!niche) return getIcp();
  const base = await getIcp();
  const row = await db.sectorSearch.findUnique({ where: { nicheKey } });
  return buildSectorIcp(base, niche, normalizeCriteria({ ...base.criteria, ...parseJSON(row?.criteria, {}) }));
}
