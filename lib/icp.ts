import { db, parseJSON } from "./db";
import { DEFAULT_CRITERIA, DEFAULT_ICP, IcpCriteria, IcpRules, LEGACY_DEFAULT_METRICS } from "@/config/icp-rules";

export type { IcpRules, IcpMetric, IcpVertical, IcpCriteria } from "@/config/icp-rules";

/** An industry search scores companies against the ICP with the industry swapped; `sector` tells the extractor what to look for. */
export interface SectorInfo { key: string; label: string; match: string }
export type ActiveIcp = Omit<IcpRules, "criteria"> & { id: string; criteria: IcpCriteria; sector?: SectorInfo };

const isUs = (s: string) => /^(us|usa|u\.s\.a?\.?|united states( of america)?)$/i.test(s.trim());
const canonGeo = (s: string) => (isUs(s) ? "US" : s.trim());

/** Accepts an array or a comma/newline separated string; trims, drops blanks, removes case-insensitive duplicates. */
export function cleanList(v: unknown, max = 200): string[] {
  const raw = Array.isArray(v) ? v : typeof v === "string" ? v.split(/[\n,]+/) : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const x of raw) {
    const s = typeof x === "string" ? x.trim() : "";
    if (!s || s.length > 120 || seen.has(s.toLowerCase())) continue;
    seen.add(s.toLowerCase());
    out.push(s);
    if (out.length >= max) break;
  }
  return out;
}

const num = (v: unknown, fallback: number, opts: { int?: boolean } = {}) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? (opts.int ? Math.round(n) : n) : fallback;
};

/** Merge a (possibly partial / invalid) criteria object over the defaults. */
export function normalizeCriteria(x: unknown): IcpCriteria {
  const o = (x ?? {}) as Record<string, unknown>;
  const D = DEFAULT_CRITERIA;
  const has = (k: string) => o[k] !== undefined && o[k] !== null;

  // Geographies: the list is authoritative; a single `country` (older configs, per-industry overrides) wins only when it is not already in the list.
  let geos = has("target_geographies") ? cleanList(o.target_geographies, 30).map(canonGeo) : [];
  const country = typeof o.country === "string" && o.country.trim() ? canonGeo(o.country) : "";
  if (country && !geos.some((g) => g.toLowerCase() === country.toLowerCase())) geos = [country];
  if (!geos.length) geos = [...D.target_geographies];
  const primary = country && geos.some((g) => g.toLowerCase() === country.toLowerCase()) ? geos.find((g) => g.toLowerCase() === country.toLowerCase())! : geos[0];
  geos = [primary, ...geos.filter((g) => g !== primary)];

  return {
    min_revenue_usd_m: num(o.min_revenue_usd_m, D.min_revenue_usd_m),
    max_revenue_usd_m: num(o.max_revenue_usd_m, D.max_revenue_usd_m),
    min_employees: num(o.min_employees, D.min_employees, { int: true }),
    max_employees: num(o.max_employees, D.max_employees, { int: true }),
    country: primary,
    target_geographies: geos,
    min_locations: num(o.min_locations, D.min_locations, { int: true }),
    max_marketing_team_size: num(o.max_marketing_team_size, D.max_marketing_team_size, { int: true }),
    // Lists: an explicitly saved empty list stays empty (the user cleared it); only a missing key falls back to the default.
    legacy_tools_watched: has("legacy_tools_watched") ? cleanList(o.legacy_tools_watched, 100) : [...D.legacy_tools_watched],
    discovery_keywords: has("discovery_keywords") ? cleanList(o.discovery_keywords, 50) : [...D.discovery_keywords],
    excluded_domains: has("excluded_domains") ? cleanList(o.excluded_domains, 500).map((d) => d.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "")) : [...D.excluded_domains],
    excluded_keywords: has("excluded_keywords") ? cleanList(o.excluded_keywords, 100) : [...D.excluded_keywords],
  };
}

type Row = {
  id: string; targetVerticals: string; targetPocTitles: string; qualificationMetrics: string; disqualifiers: string; passThreshold: number; criteria?: string;
};

function fromRow(r: Row): ActiveIcp {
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

const LEGACY_DISQUALIFIERS = [
  "Not a taxation, compliance, legal or accounting business",
  "Headquartered outside the United States",
  "Confirmed fewer than 50 employees",
  "Confirmed annual revenue below $20 million",
];

/**
 * A row still holding the previous shipped scoring set (never edited) is moved to the new default scoring set, keeping its industries,
 * contact titles, threshold and numbers. A row someone edited is left exactly as it is.
 */
async function upgradeIfUntouched(row: Row): Promise<Row> {
  const metrics = parseJSON<{ id: string; weight: number }[]>(row.qualificationMetrics, []);
  if (metrics.map((m) => `${m.id}:${m.weight}`).join(",") !== LEGACY_DEFAULT_METRICS) return row;
  const dq = parseJSON<string[]>(row.disqualifiers, []);
  return db.icpConfig.update({
    where: { id: row.id },
    data: {
      qualificationMetrics: JSON.stringify(DEFAULT_ICP.qualification_metrics),
      disqualifiers: JSON.stringify(JSON.stringify(dq) === JSON.stringify(LEGACY_DISQUALIFIERS) ? DEFAULT_ICP.disqualifiers : dq),
      criteria: JSON.stringify(normalizeCriteria(parseJSON(row.criteria, {}))),
    },
  });
}

/** Active ruleset from the DB; seeds it from config/icp-rules.ts on first use. Every module reads it through here on every run. */
export async function getIcp(): Promise<ActiveIcp> {
  const row = await db.icpConfig.findFirst({ where: { active: true }, orderBy: { updatedAt: "desc" } });
  if (row) return fromRow(await upgradeIfUntouched(row));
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
    if (!/^[a-z][a-z0-9_]*$/.test(v.key)) errors.push(`Industry #${i + 1}: key must be snake_case (a-z, 0-9, _)`);
    if (keys.has(v.key)) errors.push(`Industry key "${v.key}" is duplicated`);
    keys.add(v.key);
    if (!v.label) errors.push(`Industry "${v.key}": label required`);
    if (!v.industry_context_prompt) errors.push(`Industry "${v.key}": industry_context_prompt required`);
  });
  if (verticals.filter((v) => v.key !== "other").length < 1) errors.push("At least one target industry is required");
  // "other" is the fallback bucket for the classifier; always keep it.
  if (!keys.has("other")) verticals.push({ ...DEFAULT_ICP.target_verticals.find((v) => v.key === "other")! });

  const titles = cleanList(x.target_poc_titles, 50);
  if (!titles.length) errors.push("At least one decision-maker title is required");

  const rawM = Array.isArray(x.qualification_metrics) ? x.qualification_metrics : [];
  const metrics = rawM.map((m) => {
    const o = m as Record<string, unknown>;
    return { id: str(o?.id), name: str(o?.name), description: str(o?.description), weight: Number(o?.weight), evaluation_hint: str(o?.evaluation_hint) };
  });
  const ids = new Set<string>();
  metrics.forEach((m, i) => {
    if (!/^[a-z][a-z0-9_]*$/.test(m.id)) errors.push(`Scoring row #${i + 1}: id must be snake_case`);
    if (ids.has(m.id)) errors.push(`Scoring id "${m.id}" is duplicated`);
    ids.add(m.id);
    if (!m.name) errors.push(`Scoring "${m.id}": name required`);
    if (!Number.isFinite(m.weight) || m.weight < 0 || m.weight > 100) errors.push(`Scoring "${m.id}": weight must be 0-100`);
  });
  if (!metrics.length) errors.push("At least one scoring criterion is required");
  const total = metrics.reduce((a, m) => a + (Number.isFinite(m.weight) ? m.weight : 0), 0);
  if (metrics.length && Math.round(total * 100) / 100 !== 100) errors.push(`Scoring weights must total 100 (currently ${total})`);

  const thr = Number(x.pass_threshold ?? 70);
  if (!Number.isFinite(thr) || thr < 0 || thr > 100) errors.push("The qualification threshold must be between 0 and 100");

  // Firmographic bounds
  const rc = (x.criteria ?? {}) as Record<string, unknown>;
  const c = normalizeCriteria(rc);
  if (rc.target_geographies !== undefined && !cleanList(rc.target_geographies).length) errors.push("Add at least one target geography");
  if (c.max_employees > 0 && c.max_employees < c.min_employees) errors.push("Maximum headcount must be at least the minimum (or 0 for no limit)");
  if (c.max_revenue_usd_m > 0 && c.max_revenue_usd_m < c.min_revenue_usd_m) errors.push("Maximum revenue must be at least the minimum (or 0 for no limit)");

  const dq = (Array.isArray(x.disqualifiers) ? x.disqualifiers : []).map(str).filter(Boolean);

  if (errors.length) return { ok: false, errors };
  return { ok: true, value: { criteria: c, target_verticals: verticals, target_poc_titles: titles, qualification_metrics: metrics, disqualifiers: dq, pass_threshold: Math.round(thr) } };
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
