"use client";

import { useEffect, useMemo, useState } from "react";
import { PRIORITIES, type FirstChannel, type Priority } from "@/config/human-archive";
import { formatConfidenceLabel, formatContactStatusLabel, formatReadinessLabel } from "@/lib/ha-labels";
import type { LearnedRuleRecord, LeadRecord, ReadinessClass } from "@/lib/ha-types";
import LearnedRulesCard from "./LearnedRulesCard";

const READINESS_CLASSES: ReadinessClass[] = [
  "READY NOW",
  "HIGH POTENTIAL – NEEDS CONVERSATION",
  "LONG APPROVAL CYCLE",
  "LOW PRIORITY",
  "DISQUALIFIED",
];

export default function VerificationCentreStep({
  leads,
  learnedRules,
  busyAction,
  busyRuleId,
  onApplyCorrection,
  onToggleRule,
  onInspectLead,
}: {
  leads: LeadRecord[];
  learnedRules: LearnedRuleRecord[];
  busyAction: string | null;
  busyRuleId?: string | null;
  onApplyCorrection: (
    leadId: string,
    patch: {
      confirmBusiness?: boolean;
      rejectBusiness?: boolean;
      confirmContact?: boolean;
      personToContact?: string;
      approxWorkers?: string;
      handsOnWork?: string;
      priority?: Priority;
      readinessClass?: ReadinessClass;
      firstChannel?: FirstChannel;
      humanNotes?: string;
      editReason: string;
    },
  ) => Promise<void>;
  onToggleRule: (ruleId: string, nextActive: boolean) => Promise<void> | void;
  onInspectLead: (lead: LeadRecord) => void;
}) {
  const prioritized = useMemo(() => {
    const scoreAttention = (l: LeadRecord) => {
      let s = 0;
      if (l.confidenceLevel === "Low") s += 50;
      else if (l.confidenceLevel === "Medium") s += 25;
      if (l.primaryVerifyStatus === "Not found" || l.primaryVerifyStatus === "Unverified") s += 30;
      if (l.privacyFlags.length > 0 && !l.humanConfirmedBusiness) s += 25;
      if (!l.checkedByYou) s += 15;
      if (l.humanConfirmedBusiness && l.humanConfirmedContact) s -= 40;
      return s;
    };
    return [...leads].sort((a, b) => scoreAttention(b) - scoreAttention(a));
  }, [leads]);

  const [selectedId, setSelectedId] = useState<string | null>(prioritized[0]?.id ?? null);
  const activeLead = prioritized.find((l) => l.id === selectedId) ?? prioritized[0] ?? null;

  const [contactText, setContactText] = useState("");
  const [workersText, setWorkersText] = useState("");
  const [tasksText, setTasksText] = useState("");
  const [priority, setPriority] = useState<Priority>("High");
  const [readiness, setReadiness] = useState<ReadinessClass>("READY NOW");
  const [notes, setNotes] = useState("");
  const [editReason, setEditReason] = useState("");
  const [confirmReject, setConfirmReject] = useState(false);

  useEffect(() => {
    if (activeLead) {
      setContactText(activeLead.personToContact);
      setWorkersText(activeLead.approxWorkers);
      setTasksText(activeLead.handsOnWork);
      setPriority(activeLead.priority);
      setReadiness(activeLead.readinessClass);
      setNotes(activeLead.humanNotes ?? "");
      setEditReason("");
      setConfirmReject(false);
    }
  }, [activeLead?.id]);

  if (!activeLead) {
    return (
      <div className="page">
        <div className="card p-12 text-center">
          <h2 className="text-lg font-semibold text-ink">Nothing to check right now</h2>
          <p className="mt-1.5 text-[13.5px] text-slate-600">
            Find businesses first and any unconfirmed details will appear here for quick review.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="page grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left Queue */}
      <aside className="card flex max-h-[820px] flex-col overflow-hidden lg:col-span-4">
        <div className="border-b bg-slate-50/80 px-4 py-3">
          <div className="text-[13px] font-semibold text-ink">Businesses to Check First</div>
          <p className="text-[12px] text-slate-500">Businesses with missing contacts or unconfirmed details appear at the top.</p>
        </div>
        <div className="divide-y overflow-y-auto">
          {prioritized.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => setSelectedId(l.id)}
              className={`flex w-full flex-col gap-1 px-4 py-3 text-left transition ${
                l.id === activeLead.id ? "bg-tint/80" : "hover:bg-slate-50"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-semibold text-ink text-[13.5px]">{l.companyName}</span>
                <span className={`pill ${l.confidenceLevel === "High" ? "pill-ok" : l.confidenceLevel === "Medium" ? "pill-warn" : "pill-bad"} !text-[10.5px]`}>
                  {formatConfidenceLabel(l.confidenceLevel)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11.5px] text-slate-500">
                <span>{formatContactStatusLabel(l.primaryVerifyStatus)}</span>
                <span>{l.checkedByYou ? "Checked ✓" : "Needs check"}</span>
              </div>
            </button>
          ))}
        </div>
      </aside>

      {/* Right Quality Check Workspace */}
      <section className="space-y-5 lg:col-span-8">
        <div className="card p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
            <div>
              <div className="text-[12px] font-medium text-slate-500">
                {activeLead.industry} · {activeLead.city} · {formatConfidenceLabel(activeLead.confidenceLevel)}
              </div>
              <button onClick={() => onInspectLead(activeLead)} className="mt-0.5 text-xl font-semibold text-ink hover:text-cobalt hover:underline text-left">
                {activeLead.companyName}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!!busyAction}
                onClick={() =>
                  onApplyCorrection(activeLead.id, {
                    confirmBusiness: true,
                    editReason: "Team confirmed business details",
                  })
                }
                className={`rounded-xl border px-3 py-1.5 text-[12.5px] font-medium ${
                  activeLead.humanConfirmedBusiness ? "border-emerald-300 bg-emerald-100 text-emerald-900" : "bg-surface hover:bg-emerald-50"
                }`}
              >
                {activeLead.humanConfirmedBusiness ? "Business Confirmed ✓" : "Confirm Business"}
              </button>
              <button
                type="button"
                disabled={!!busyAction}
                onClick={() =>
                  onApplyCorrection(activeLead.id, {
                    confirmContact: true,
                    editReason: "Team confirmed right person to contact",
                  })
                }
                className={`rounded-xl border px-3 py-1.5 text-[12.5px] font-medium ${
                  activeLead.humanConfirmedContact ? "border-emerald-300 bg-emerald-100 text-emerald-900" : "bg-surface hover:bg-emerald-50"
                }`}
              >
                {activeLead.humanConfirmedContact ? "Contact Confirmed ✓" : "Confirm Contact"}
              </button>
              {!confirmReject ? (
                <button
                  type="button"
                  disabled={!!busyAction}
                  onClick={() => setConfirmReject(true)}
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-[12.5px] font-medium text-rose-800 hover:bg-rose-100"
                >
                  Not a Fit
                </button>
              ) : (
                <div className="flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-2.5 py-1">
                  <span className="text-[12px] text-rose-900">Remove from outreach?</span>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmReject(false);
                      void onApplyCorrection(activeLead.id, {
                        rejectBusiness: true,
                        editReason: editReason.trim() || "Marked not a fit during review",
                      });
                    }}
                    className="rounded-lg bg-rose-600 px-2 py-0.5 text-[11.5px] font-medium text-white"
                  >
                    Yes
                  </button>
                  <button type="button" onClick={() => setConfirmReject(false)} className="px-2 py-0.5 text-[11.5px] text-slate-600">
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>

          {activeLead.confidenceLevel === "Low" && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-[13px] text-amber-900">
              We haven&apos;t found enough reliable information yet. Please check this business before contacting them.
            </div>
          )}

          {activeLead.privacyFlags.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-[12.5px] text-amber-900">
              <b>Privacy reminder:</b> {activeLead.privacyFlags.join(" ")}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void onApplyCorrection(activeLead.id, {
                personToContact: contactText,
                approxWorkers: workersText,
                handsOnWork: tasksText,
                priority,
                readinessClass: readiness,
                humanNotes: notes,
                editReason: editReason.trim() || "Updated during team check",
              });
            }}
            className="space-y-3"
          >
            <label className="block text-[12.5px] font-medium text-ink">
              Best Person to Contact
              <input type="text" value={contactText} onChange={(e) => setContactText(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2 text-[13.5px]" />
            </label>
            <label className="block text-[12.5px] font-medium text-ink">
              Estimated Number of Workers
              <input type="text" value={workersText} onChange={(e) => setWorkersText(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2 text-[13.5px]" />
            </label>
            <label className="block text-[12.5px] font-medium text-ink">
              Hands-on Work We Could Record
              <input type="text" value={tasksText} onChange={(e) => setTasksText(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2 text-[13.5px]" />
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-[12.5px] font-medium text-ink">
                How Good a Match?
                <select value={priority} onChange={(e) => setPriority(e.target.value as Priority)} className="mt-1 w-full rounded-xl border px-3 py-2 text-[13px]">
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p === "High" ? "Strong match" : p === "Medium" ? "Moderate match" : "Lower match"}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-[12.5px] font-medium text-ink">
                Ready to Work With?
                <select value={readiness} onChange={(e) => setReadiness(e.target.value as ReadinessClass)} className="mt-1 w-full rounded-xl border px-3 py-2 text-[13px]">
                  {READINESS_CLASSES.map((rc) => (
                    <option key={rc} value={rc}>
                      {formatReadinessLabel(rc)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="block text-[12.5px] font-medium text-ink">
              Notes for the Team
              <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2 text-[13px]" />
            </label>
            <label className="block text-[12.5px] font-medium text-ink">
              Reason for Update (optional)
              <input
                type="text"
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="For example: Confirmed workshop headcount by phone"
                className="mt-1 w-full rounded-xl border px-3 py-2 text-[13px]"
              />
            </label>

            <div className="flex justify-end pt-2">
              <button type="submit" disabled={!!busyAction} className="btn-accent px-5 py-2 text-[13.5px]">
                {busyAction ? "Saving..." : "Save Confirmed Details"}
              </button>
            </div>
          </form>
        </div>

        {/* Team Change History */}
        <div className="card p-5">
          <div className="text-[13px] font-semibold text-ink mb-2">Previous Changes ({activeLead.auditLogs.length})</div>
          {activeLead.auditLogs.length === 0 ? (
            <p className="text-[12.5px] text-slate-500">No manual updates recorded yet.</p>
          ) : (
            <div className="divide-y">
              {activeLead.auditLogs.map((a) => (
                <div key={a.id} className="py-2.5 text-[12.5px]">
                  <div className="flex items-center justify-between font-medium text-ink">
                    <span>{a.field}</span>
                    <span className="text-[11px] text-slate-500">{new Date(a.createdAt).toLocaleString()}</span>
                  </div>
                  <div className="mt-0.5 text-slate-700">
                    <span className="text-rose-700 line-through">{a.previousValue || "(empty)"}</span> →{" "}
                    <span className="font-medium text-emerald-700">{a.updatedValue}</span>
                  </div>
                  <div className="text-[11.5px] text-slate-500">{a.reason}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <LearnedRulesCard rules={learnedRules} busyRuleId={busyRuleId} onToggleRule={onToggleRule} />
      </section>
    </div>
  );
}
