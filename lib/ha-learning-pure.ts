import { parseWorkerCount } from "./ha-economics";
import type { LearnedRuleCategory, LearnedRuleRecord } from "./ha-types";

export interface DraftLearnedRule {
  ruleKey: string;
  category: LearnedRuleCategory;
  industry: string;
  pattern: string;
  title: string;
  instruction: string;
  sourceCompany: string;
  sourceReason: string;
}

const TITLE_PATTERNS = [
  "Managing Director",
  "Co-Founder",
  "Founder",
  "Proprietor",
  "Operations Head",
  "Operations Manager",
  "Workshop Manager",
  "Service Head",
  "Service Manager",
  "Plant Manager",
  "Branch Manager",
  "Lab Director",
  "Quality Head",
  "Owner",
  "Partner",
  "Director",
];

function extractTitleToken(raw: string): string | null {
  const lower = raw.toLowerCase();
  for (const title of TITLE_PATTERNS) {
    if (lower.includes(title.toLowerCase())) return title;
  }
  const paren = raw.match(/[-—(]\s*([A-Za-z\s/&]{3,40}?)(?:\)|$|\()/);
  const candidate = paren?.[1]?.trim();
  if (candidate && !/gmail|http|linkedin|verified/i.test(candidate)) {
    return candidate;
  }
  return null;
}

function normalizePatternKey(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
}

/**
 * Automatically captures structured closed-loop learning rules whenever a user
 * rejects a business or corrects details in Check Details / Business Details.
 */
export function extractLearnedRulesFromFeedback(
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
): DraftLearnedRule[] {
  const rules: DraftLearnedRule[] = [];
  const reason = patch.editReason?.trim() || "Human team review";

  // 1. Rejected business type pattern
  if (patch.rejectBusiness === true || patch.readinessClass === "DISQUALIFIED") {
    const typeClean = existing.businessType.trim() || existing.companyName.trim();
    const pattern = typeClean.toLowerCase().slice(0, 80);
    rules.push({
      ruleKey: `rej:${normalizePatternKey(existing.industry)}:${normalizePatternKey(pattern)}`,
      category: "rejected_business_type",
      industry: existing.industry,
      pattern,
      title: `Avoid business type: ${typeClean}`,
      instruction: `Filter out or penalize listings similar to "${typeClean}" in ${existing.industry} (${reason}).`,
      sourceCompany: existing.companyName,
      sourceReason: reason,
    });
  }

  // 2. Preferred decision-maker title
  if (
    patch.confirmContact === true ||
    (typeof patch.personToContact === "string" && patch.personToContact.trim() !== existing.personToContact.trim()) ||
    (typeof patch.primaryTitle === "string" && patch.primaryTitle.trim() !== (existing.primaryTitle || "").trim())
  ) {
    const sourceStr = patch.primaryTitle || patch.personToContact || existing.primaryTitle || existing.personToContact;
    const titleToken = extractTitleToken(sourceStr);
    if (titleToken) {
      rules.push({
        ruleKey: `title:${normalizePatternKey(existing.industry)}:${normalizePatternKey(titleToken)}`,
        category: "preferred_title",
        industry: existing.industry,
        pattern: titleToken.toLowerCase(),
        title: `Prefer contact role: ${titleToken}`,
        instruction: `Prioritize "${titleToken}" when searching and ranking decision-makers for ${existing.industry} businesses.`,
        sourceCompany: existing.companyName,
        sourceReason: reason,
      });
    }
  }

  // 3. Worker-count estimation adjustment
  if (typeof patch.approxWorkers === "string" && patch.approxWorkers.trim() !== existing.approxWorkers.trim()) {
    const prevCount = parseWorkerCount(existing.approxWorkers);
    const nextCount = parseWorkerCount(patch.approxWorkers);
    if (prevCount > 0 && nextCount > 0 && prevCount !== nextCount) {
      const direction = nextCount > prevCount ? "higher" : "lower";
      const ratio = Math.round((nextCount / prevCount) * 100) / 100;
      const typeClean = existing.businessType.trim() || existing.industry;
      rules.push({
        ruleKey: `workers:${normalizePatternKey(existing.industry)}:${normalizePatternKey(typeClean)}:${direction}`,
        category: "worker_adjustment",
        industry: existing.industry,
        pattern: `${direction}:${ratio}:${typeClean.toLowerCase().slice(0, 50)}`,
        title: `Worker estimate ${direction} for ${typeClean} (~${prevCount} → ~${nextCount})`,
        instruction: `Adjust headcount estimates ${direction} (factor ~${ratio}x) for "${typeClean}" sites based on verified team count (${reason}).`,
        sourceCompany: existing.companyName,
        sourceReason: reason,
      });
    }
  }

  // 4. Hands-on task refinement
  if (
    typeof patch.handsOnWork === "string" &&
    patch.handsOnWork.trim().length >= 8 &&
    patch.handsOnWork.trim() !== existing.handsOnWork.trim()
  ) {
    const editedTasks = patch.handsOnWork.trim().slice(0, 120);
    rules.push({
      ruleKey: `task:${normalizePatternKey(existing.industry)}:${normalizePatternKey(existing.businessType)}`,
      category: "task_preference",
      industry: existing.industry,
      pattern: editedTasks.toLowerCase(),
      title: `Prioritize task focus: ${editedTasks.slice(0, 55)}`,
      instruction: `Look for and highlight hands-on tasks like "${editedTasks}" for ${existing.businessType || existing.industry}.`,
      sourceCompany: existing.companyName,
      sourceReason: reason,
    });
  }

  return rules;
}

export function matchesRejectedBusinessRule(text: string, rules: LearnedRuleRecord[]): LearnedRuleRecord | null {
  const lower = text.toLowerCase();
  for (const r of rules) {
    if (!r.active || r.category !== "rejected_business_type") continue;
    const words = r.pattern
      .split(/\s+/)
      .map((w) => w.replace(/[^a-z0-9]/g, ""))
      .filter((w) => w.length >= 4 && !["store", "shop", "center", "centre", "service"].includes(w));
    if (lower.includes(r.pattern)) return r;
    if (words.length >= 2 && words.every((w) => lower.includes(w))) return r;
  }
  return null;
}

export function matchesPreferredTitleRule(title: string | null | undefined, rules: LearnedRuleRecord[]): LearnedRuleRecord | null {
  if (!title) return null;
  const lower = title.toLowerCase();
  return rules.find((r) => r.active && r.category === "preferred_title" && lower.includes(r.pattern.toLowerCase())) ?? null;
}

export function workerAdjustmentFactor(
  industry: string,
  businessType: string,
  rules: LearnedRuleRecord[],
): { factor: number; appliedRule?: LearnedRuleRecord } {
  const btLower = businessType.toLowerCase();
  const matching = rules.filter(
    (r) =>
      r.active &&
      r.category === "worker_adjustment" &&
      (r.industry === "All" || r.industry.toLowerCase() === industry.toLowerCase()),
  );
  for (const r of matching) {
    const parts = r.pattern.split(":");
    const ratio = Number(parts[1]);
    const targetType = parts.slice(2).join(":");
    if (Number.isFinite(ratio) && ratio > 0.3 && ratio < 3 && (!targetType || btLower.includes(targetType) || targetType.includes(btLower.slice(0, 12)))) {
      return { factor: ratio, appliedRule: r };
    }
  }
  return { factor: 1 };
}

export function formatLearnedRulesForPrompt(rules: LearnedRuleRecord[], limit = 10): string {
  const active = rules.filter((r) => r.active).slice(0, limit);
  if (active.length === 0) return "";
  const lines = active.map((r, i) => `${i + 1}. [${r.category}] ${r.instruction}`);
  return `\nLEARNED TEAM FEEDBACK RULES (Apply strictly from prior human reviews):\n${lines.join("\n")}`;
}

export function buildDemoSeedLearnedRules(): LearnedRuleRecord[] {
  const now = new Date("2026-12-02T10:00:00.000Z").toISOString();
  return [
    {
      id: "demo-rule-1",
      ruleKey: "rej:repair_and_servicing:retail_accessories_counter",
      category: "rejected_business_type",
      industry: "Repair and Servicing",
      pattern: "accessories retail",
      title: "Avoid business type: Mobile accessories retail counter",
      instruction: "Filter out phone cover/tempered-glass retail stalls with no technical repair bench.",
      sourceCompany: "Gaffar Market Tempered Glass & Covers Stall",
      sourceReason: "Pure retail counter — no repair bench",
      occurrences: 3,
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "demo-rule-2",
      ruleKey: "title:repair_and_servicing:service_head",
      category: "preferred_title",
      industry: "Repair and Servicing",
      pattern: "service head",
      title: "Prefer contact role: Service Head / Operations Head",
      instruction: "Prioritize Service Head and Operations Head contacts for multi-branch workshops.",
      sourceCompany: "CoolCare Home Appliance & AC Workshop",
      sourceReason: "Confirmed faster scheduling approval through floor Service Head",
      occurrences: 2,
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "demo-rule-3",
      ruleKey: "workers:repair_and_servicing:ev_workshop:higher",
      category: "worker_adjustment",
      industry: "Repair and Servicing",
      pattern: "higher:1.25:electric two-wheeler",
      title: "Worker estimate higher for EV workshops (1.25x)",
      instruction: "EV battery & motor workshops typically run larger split shifts than Google review counts suggest.",
      sourceCompany: "Hyderabad EV & E-Bike Service Hub",
      sourceReason: "Team verified higher active shift count during check",
      occurrences: 1,
      active: true,
      createdAt: now,
      updatedAt: now,
    },
  ];
}
