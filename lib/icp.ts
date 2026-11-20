import { db, parseJSON } from "./db";
import { DEFAULT_CRITERIA, DEFAULT_ICP, IcpCriteria, IcpRules } from "@/config/icp-rules";

export type { IcpRules, IcpMetric, IcpVertical, IcpCriteria } from "@/config/icp-rules";

/** An industry search scores companies against the ICP with the industry swapped; `sector` tells the extractor what to look for. */
export interface SectorInfo { key: string; label: string; match: string }
export type ActiveIcp = Omit<IcpRules, "criteria"> & { id: string; criteria: IcpCriteria; sector?: SectorInfo };

/** Merge a (possibly partial / invalid) criteria object over the defaults. */
export function normalizeCriteria(x: unknown): IcpCriteria {
  const o = (x ?? {}) as Partial<Record<keyof IcpCriteria, unknown>>;
  const rev = Number(o.min_revenue_usd_m);
  const emp = Number(o.min_employees);
  const country = typeof o.country === "string" && o.country.trim() ? o.country.trim() : DEFAULT_CRITERIA.country;
  return {
    min_revenue_usd_m: Number.isFinite(rev) && rev >= 0 ? rev : DEFAULT_CRITERIA.min_revenue_usd_m,
    min_employees: Number.isFinite(emp) && emp >= 0 ? Math.round(emp) : DEFAULT_CRITERIA.min_employees,
    country: /^(us|usa|united states)$/i.test(country) ? "US" : country,
  };
}

function fromRow(r: {
  id: string; targetVerticals: string; targetPocTitles: string; qualificationMetrics: string; disqualifiers: string; passThreshold: number; criteria?: string;
}): ActiveIcp {
  return {
    id: r.id,
    criteria: normalizeCriteria(parseJSON(r.criteria, {})),
    target_verticals: parseJSON(r.targetVerticals, DEFAULT_ICP.target_verticals),
    target_poc_titles: parseJSON(r.targetPocTitles, DEFAULT_ICP.target_poc_titles),
    qualification_metrics: parseJSON(r.qualificationMetrics, DEFAULT_ICP.qualification_metrics),
    disqualifiers: parseJSON(r.disqualifiers, []),
    pass_threshold: r.passThreshold,
  };
}

const toRow = (v: IcpRules) => ({
  criteria: JSON.stringify(normalizeCriteria(v.criteria)),
  targetVerticals: JSON.stringify(v.target_verticals),
  targetPocTitles: JSON.stringify(v.target_poc_titles),
  qualificationMetrics: JSON.stringify(v.qualification_metrics),
  disqualifiers: JSON.stringify(v.disqualifiers),
  passThreshold: v.pass_threshold,
});

/** Active ruleset from the DB; seeds it from config/icp-rules.ts on first use. */
export async function getIcp(): Promise<ActiveIcp> {
  const row = await db.icpConfig.findFirst({ where: { active: true }, orderBy: { updatedAt: "desc" } });
  if (row) return fromRow(row);
  return fromRow(await db.icpConfig.create({ data: toRow(DEFAULT_ICP) }));
}

export async function saveIcp(v: IcpRules): Promise<ActiveIcp> {
  const cur = await getIcp();
  return fromRow(await db.icpConfig.update({ where: { id: cur.id }, data: toRow(v) }));
}

export const resetIcp = () => saveIcp(DEFAULT_ICP);

export function validateIcp(input: unknown): { ok: true; value: IcpRules } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const x = (input ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

  const rawV = Array.isArray(x.target_verticals) ? x.target_verticals : [];
  const verticals = rawV.map((v) => {
    const o = v as Record<string, unknown>;
    return { key: str(o?.key), label: str(o?.label), industry_context_prompt: str(o?.industry_context_prompt) };
  });
  const keys = new Set<string>();
  verticals.forEach((v, i) => {
    if (!/^[a-z][a-z0-9_]*$/.test(v.key)) errors.push(`Vertical #${i + 1}: key must be snake_case (a-z, 0-9, _)`);
    if (keys.has(v.key)) errors.push(`Vertical key "${v.key}" is duplicated`);
    keys.add(v.key);
    if (!v.label) errors.push(`Vertical "${v.key}": label required`);
    if (!v.industry_context_prompt) errors.push(`Vertical "${v.key}": industry_context_prompt required`);
  });
  if (!verticals.length) errors.push("At least one vertical is required");
  // "other" is the fallback bucket for the classifier; always keep it.
  if (!keys.has("other")) verticals.push({ ...DEFAULT_ICP.target_verticals.find((v) => v.key === "other")! });

  const titles = (Array.isArray(x.target_poc_titles) ? x.target_poc_titles : []).map(str).filter(Boolean);
  if (!titles.length) errors.push("At least one target POC title is required");

  const rawM = Array.isArray(x.qualification_metrics) ? x.qualification_metrics : [];
  const metrics = rawM.map((m) => {
    const o = m as Record<string, unknown>;
    return { id: str(o?.id), name: str(o?.name), description: str(o?.description), weight: Number(o?.weight), evaluation_hint: str(o?.evaluation_hint) };
  });
  const ids = new Set<string>();
  metrics.forEach((m, i) => {
    if (!/^[a-z][a-z0-9_]*$/.test(m.id)) errors.push(`Metric #${i + 1}: id must be snake_case`);
    if (ids.has(m.id)) errors.push(`Metric id "${m.id}" is duplicated`);
    ids.add(m.id);
    if (!m.name) errors.push(`Metric "${m.id}": name required`);
    if (!Number.isFinite(m.weight) || m.weight < 0 || m.weight > 100) errors.push(`Metric "${m.id}": weight must be 0-100`);
  });
  if (!metrics.length) errors.push("At least one qualification metric is required");
  const total = metrics.reduce((a, m) => a + (Number.isFinite(m.weight) ? m.weight : 0), 0);
  if (metrics.length && Math.round(total * 100) / 100 !== 100) errors.push(`Metric weights must total 100 (currently ${total})`);

  const thr = Number(x.pass_threshold ?? 70);
  if (!Number.isFinite(thr) || thr < 0 || thr > 100) errors.push("pass_threshold must be between 0 and 100");

  const dq = (Array.isArray(x.disqualifiers) ? x.disqualifiers : []).map(str).filter(Boolean);

  if (errors.length) return { ok: false, errors };
  return { ok: true, value: { criteria: normalizeCriteria(x.criteria), target_verticals: verticals, target_poc_titles: titles, qualification_metrics: metrics, disqualifiers: dq, pass_threshold: Math.round(thr) } };
}

/**
 * Builds a title matcher from the configured titles. Returns the index of the best (lowest) matching
 * configured title, or 99 if none. Abbreviations are normalized so "Vice President of Marketing" matches "VP Marketing".
 */
export function titleMatcher(titles: string[]) {
  const norm = (s: string) =>
    s.toLowerCase()
      .replace(/vice president/g, "vp")
      .replace(/chief operating officer/g, "coo")
      .replace(/chief marketing officer/g, "cmo")
      .replace(/chief executive officer/g, "ceo")
      .replace(/\b(of|the|and|&)\b/g, " ")
      .replace(/[^a-z0-9 ]/g, " ")
      .split(/\s+/)
      .filter(Boolean);
  const entries = titles.map(norm);
  return (title?: string | null): number => {
    if (!title) return 99;
    const t = new Set(norm(title));
    const i = entries.findIndex((e) => e.length > 0 && e.every((tok) => t.has(tok)));
    return i === -1 ? 99 : i;
  };
}
