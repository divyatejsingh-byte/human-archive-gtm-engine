import type { LearnedRule } from "@prisma/client";
import { db } from "./db";
import { extractLearnedRulesFromFeedback } from "./ha-learning-pure";
import type { LearnedRuleCategory, LearnedRuleRecord } from "./ha-types";

export function serializeLearnedRule(r: LearnedRule): LearnedRuleRecord {
  return {
    id: r.id,
    ruleKey: r.ruleKey,
    category: (r.category as LearnedRuleCategory) || "rejected_business_type",
    industry: r.industry,
    pattern: r.pattern,
    title: r.title,
    instruction: r.instruction,
    sourceCompany: r.sourceCompany,
    sourceReason: r.sourceReason,
    occurrences: r.occurrences,
    active: r.active,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

export async function listLearnedRules(limit = 50): Promise<LearnedRuleRecord[]> {
  const rows = await db.learnedRule.findMany({
    orderBy: [{ active: "desc" }, { occurrences: "desc" }, { updatedAt: "desc" }],
    take: limit,
  });
  return rows.map(serializeLearnedRule);
}

/**
 * Fetches the top N active learned rules prioritized for the requested industry (plus global "All" rules).
 */
export async function getTopActiveLearnedRules(industry: string, limit = 10): Promise<LearnedRuleRecord[]> {
  const rows = await db.learnedRule.findMany({
    where: {
      active: true,
      OR: [{ industry }, { industry: "All" }],
    },
    orderBy: [{ occurrences: "desc" }, { updatedAt: "desc" }],
    take: limit,
  });
  if (rows.length >= limit) return rows.map(serializeLearnedRule);

  // Fill remaining slots with active rules across other industries if < limit
  const existingIds = rows.map((r) => r.id);
  const extra = await db.learnedRule.findMany({
    where: {
      active: true,
      ...(existingIds.length > 0 ? { id: { notIn: existingIds } } : {}),
    },
    orderBy: [{ occurrences: "desc" }, { updatedAt: "desc" }],
    take: limit - rows.length,
  });
  return [...rows, ...extra].map(serializeLearnedRule);
}

export async function captureLearnedRulesFromPatch(
  existing: {
    companyName: string;
    industry: string;
    businessType: string;
    approxWorkers: string;
    handsOnWork: string;
    personToContact: string;
    primaryTitle: string | null;
  },
  patch: {
    rejectBusiness?: boolean;
    confirmContact?: boolean;
    readinessClass?: string;
    personToContact?: string;
    primaryTitle?: string | null;
    approxWorkers?: string;
    handsOnWork?: string;
    editReason?: string;
  },
): Promise<LearnedRuleRecord[]> {
  const drafts = extractLearnedRulesFromFeedback(existing, patch);
  if (drafts.length === 0) return [];

  const saved: LearnedRule[] = [];
  for (const d of drafts) {
    const row = await db.learnedRule.upsert({
      where: { ruleKey: d.ruleKey },
      create: {
        ruleKey: d.ruleKey,
        category: d.category,
        industry: d.industry,
        pattern: d.pattern,
        title: d.title,
        instruction: d.instruction,
        sourceCompany: d.sourceCompany,
        sourceReason: d.sourceReason,
        occurrences: 1,
        active: true,
      },
      update: {
        occurrences: { increment: 1 },
        title: d.title,
        instruction: d.instruction,
        sourceCompany: d.sourceCompany,
        sourceReason: d.sourceReason,
      },
    });
    saved.push(row);
  }
  return saved.map(serializeLearnedRule);
}

export async function toggleLearnedRule(id: string, active: boolean): Promise<LearnedRuleRecord> {
  const updated = await db.learnedRule.update({
    where: { id },
    data: { active },
  });
  return serializeLearnedRule(updated);
}
