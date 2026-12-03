"use client";

import type { LearnedRuleCategory, LearnedRuleRecord } from "@/lib/ha-types";

function categoryLabel(cat: LearnedRuleCategory): { text: string; cls: string } {
  switch (cat) {
    case "rejected_business_type":
      return { text: "Avoid Type", cls: "pill-bad" };
    case "preferred_title":
      return { text: "Preferred Contact", cls: "pill-ok" };
    case "worker_adjustment":
      return { text: "Team Size Estimate", cls: "pill-warn" };
    case "task_preference":
      return { text: "Work Focus", cls: "pill-brand" };
  }
}

export default function LearnedRulesCard({
  rules,
  busyRuleId,
  onToggleRule,
}: {
  rules: LearnedRuleRecord[];
  busyRuleId?: string | null;
  onToggleRule: (ruleId: string, nextActive: boolean) => Promise<void> | void;
}) {
  const activeCount = rules.filter((r) => r.active).length;

  return (
    <section className="card p-5 space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-[14.5px] font-semibold text-ink">Active Learned Rules (from Human Feedback)</h3>
          <p className="mt-0.5 text-[12.5px] text-slate-500">
            Automatically learned when your team rejects a business or corrects contact and worker details. The top 10 active rules guide future searches.
          </p>
        </div>
        <span className="pill pill-brand tabular-nums">
          {activeCount} active rule{activeCount === 1 ? "" : "s"}
        </span>
      </div>

      {rules.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-slate-50/70 px-4 py-4 text-[13px] text-slate-600">
          No rules learned yet. Reject an unsuitable business or update contact/worker details above to automatically teach future searches.
        </div>
      ) : (
        <ul className="divide-y rounded-xl border">
          {rules.map((rule) => {
            const cat = categoryLabel(rule.category);
            return (
              <li
                key={rule.id}
                className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-[13px] transition ${
                  rule.active ? "bg-surface" : "bg-slate-50/70 opacity-65"
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`pill ${cat.cls} !text-[10.5px]`}>{cat.text}</span>
                    <span className="pill pill-neutral !text-[10.5px]">{rule.industry}</span>
                    <span className="font-medium text-ink">{rule.title}</span>
                    <span className="tabular-nums text-[11px] font-medium text-slate-500">×{rule.occurrences}</span>
                  </div>
                  <p className="text-[12px] text-slate-600">{rule.instruction}</p>
                  {rule.sourceCompany && (
                    <div className="text-[11px] text-slate-400">
                      From: {rule.sourceCompany}
                      {rule.sourceReason ? ` — ${rule.sourceReason}` : ""}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={rule.active}
                  disabled={busyRuleId === rule.id}
                  onClick={() => void onToggleRule(rule.id, !rule.active)}
                  className={`shrink-0 rounded-full border px-3 py-1 text-[12px] font-medium transition ${
                    rule.active
                      ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                      : "border-slate-300 bg-surface text-slate-500 hover:text-ink"
                  }`}
                >
                  {busyRuleId === rule.id ? "Updating..." : rule.active ? "On ✓" : "Off"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
