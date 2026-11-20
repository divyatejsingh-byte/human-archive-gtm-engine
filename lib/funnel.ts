import { db } from "./db";
import { getIcp } from "./icp";
import { NICHES } from "../config/industry-map";

export const STAGES = ["scraped", "qualified", "contacted", "converted"] as const;
export type Stage = (typeof STAGES)[number];
export const stageRank = (s: string) => Math.max(0, STAGES.indexOf(s as Stage));

/**
 * Keeps every lead's funnel stage consistent with the facts on the record (single source of truth for the invariants):
 *  - shortlisted (scored >= threshold, or fast-track) and still "scraped"  -> qualified
 *  - "qualified" but no longer shortlisted after a re-score               -> back to scraped
 *  - an email has been sent/marked sent but stage is scraped/qualified     -> contacted
 * "contacted" and "converted" are never demoted automatically. Pass ids to limit the work.
 */
export async function reconcileStages(ids?: string[]) {
  const rows = await db.company.findMany({
    where: ids ? { id: { in: ids } } : undefined,
    select: {
      id: true, stage: true, shortlistStatus: true, analyzedAt: true, qualifiedAt: true, contactedAt: true,
      draft: { select: { sentAt: true } },
    },
  });
  for (const r of rows) {
    let stage = r.stage;
    const patch: Record<string, unknown> = {};
    let qualifiedAt = r.qualifiedAt;
    const qualifies = r.shortlistStatus === "shortlisted";
    if (stage === "scraped" && qualifies) {
      stage = "qualified";
      qualifiedAt = qualifiedAt ?? r.analyzedAt ?? new Date();
    } else if (stage === "qualified" && !qualifies) {
      stage = "scraped";
      qualifiedAt = null;
    }
    if ((stage === "scraped" || stage === "qualified") && r.draft?.sentAt) {
      stage = "contacted";
      qualifiedAt = qualifiedAt ?? r.draft.sentAt;
      patch.contactedAt = r.contactedAt ?? r.draft.sentAt;
    }
    if (stage !== r.stage) patch.stage = stage;
    if (qualifiedAt?.getTime() !== r.qualifiedAt?.getTime()) patch.qualifiedAt = qualifiedAt;
    if (Object.keys(patch).length) await db.company.update({ where: { id: r.id }, data: patch });
  }
}

/** Funnel transition: lead was emailed (Resend success) or marked contacted by hand. */
export async function setContacted(companyId: string, at = new Date()) {
  const c = await db.company.findUniqueOrThrow({ where: { id: companyId } });
  if (stageRank(c.stage) >= stageRank("contacted")) return;
  await db.company.update({ where: { id: companyId }, data: { stage: "contacted", contactedAt: at, qualifiedAt: c.qualifiedAt ?? at } });
}

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);
const DAY = 86_400_000;

export async function funnelMetrics() {
  await reconcileStages();
  const [rows, icp] = await Promise.all([
    db.company.findMany({
      select: { source: true, vertical: true, stage: true, createdAt: true, qualifiedAt: true, contactedAt: true, convertedAt: true, estimatedDealValue: true },
    }),
    getIcp(),
  ]);
  const since = Date.now() - 7 * DAY;
  const entered = (r: (typeof rows)[number]): (Date | null)[] => [r.createdAt, r.qualifiedAt, r.contactedAt, r.convertedAt];

  // "reached" is cumulative (a converted lead was also scraped, qualified and contacted); "current" is where it sits now.
  const reached = STAGES.map((_, k) => rows.filter((r) => stageRank(r.stage) >= k).length);
  const current = STAGES.map((s) => rows.filter((r) => r.stage === s).length);
  const delta7 = STAGES.map((_, k) => rows.filter((r) => stageRank(r.stage) >= k && (entered(r)[k]?.getTime() ?? 0) >= since).length);
  const dealValue = rows.reduce((a, r) => a + (r.stage === "converted" ? r.estimatedDealValue ?? 0 : 0), 0);

  const group = (keyOf: (r: (typeof rows)[number]) => string, label: (k: string) => string) => {
    const m = new Map<string, number[]>();
    for (const r of rows) {
      const k = keyOf(r);
      const arr = m.get(k) ?? [0, 0, 0, 0];
      for (let i = 0; i <= stageRank(r.stage); i++) arr[i]++;
      m.set(k, arr);
    }
    return [...m.entries()]
      .map(([key, counts]) => ({ key, label: label(key), counts }))
      .sort((a, b) => b.counts[0] - a.counts[0]);
  };
  const vLabel = new Map([...NICHES.map((n) => [n.key, n.label] as const), ...icp.target_verticals.map((v) => [v.key, v.label] as const)]);

  return {
    stages: STAGES.map((key, k) => ({ key, reached: reached[k], current: current[k], delta7: delta7[k] })),
    rates: {
      scrapedToQualified: pct(reached[1], reached[0]),
      qualifiedToContacted: pct(reached[2], reached[1]),
      contactedToConverted: pct(reached[3], reached[2]),
    },
    dealValue,
    byVertical: group((r) => r.vertical ?? "unclassified", (k) => vLabel.get(k) ?? (k === "unclassified" ? "Unclassified" : k)),
    bySource: group((r) => r.source, (k) => (k === "custom_entry" ? "Custom Entry" : "Found by scan")),
  };
}
