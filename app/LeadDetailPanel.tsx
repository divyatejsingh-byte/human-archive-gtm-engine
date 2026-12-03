"use client";

import { useEffect, useMemo, useState } from "react";
import { computeDeploymentEconomics, parseSiteCount } from "@/lib/ha-economics";
import { buildDeploymentOpportunityReport, buildDetailedEvidenceItems } from "@/lib/ha-intelligence";
import {
  companyInitials,
  domainFromUrl,
  formatConfidenceLabel,
  formatContactStatusLabel,
  formatCriterionLabel,
  formatEvidenceStatusLabel,
  formatPipelineStageLabel,
  formatReadinessLabel,
} from "@/lib/ha-labels";
import type { AppSettingsRecord, EvidenceVerificationClass, LeadRecord } from "@/lib/ha-types";

export type LeadDetailTab = "intel" | "opportunity" | "evidence" | "pitch" | "audit";

function verificationBadgeTone(vStatus: EvidenceVerificationClass | undefined, legacy: "verified" | "estimated" | "unverified") {
  if (vStatus === "Human-confirmed") return "pill-brand";
  if (vStatus === "Directly verified" || vStatus === "Supported by source") return "pill-ok";
  if (vStatus === "AI-estimated") return "pill-warn";
  if (vStatus === "Unverified") return "pill-bad";
  if (legacy === "verified") return "pill-ok";
  if (legacy === "estimated") return "pill-warn";
  return "pill-bad";
}

function readinessPill(rc: LeadRecord["readinessClass"]) {
  if (rc === "READY NOW") return "pill-ok";
  if (rc === "HIGH POTENTIAL – NEEDS CONVERSATION") return "pill-brand";
  if (rc === "LONG APPROVAL CYCLE") return "pill-warn";
  if (rc === "DISQUALIFIED") return "pill-bad";
  return "pill-neutral";
}

export default function LeadDetailPanel({
  lead,
  settings,
  initialTab = "intel",
  onClose,
  onOpenOutreach,
  onSaveHumanNotes,
  onConfirmBusiness,
  onConfirmContact,
  onRejectBusiness,
  onTogglePriorityList,
}: {
  lead: LeadRecord;
  settings: AppSettingsRecord;
  initialTab?: LeadDetailTab;
  onClose: () => void;
  onOpenOutreach: (lead: LeadRecord) => void;
  onSaveHumanNotes: (leadId: string, notes: string) => Promise<void> | void;
  onConfirmBusiness: (leadId: string) => Promise<void> | void;
  onConfirmContact: (leadId: string) => Promise<void> | void;
  onRejectBusiness: (leadId: string) => Promise<void> | void;
  onTogglePriorityList?: (lead: LeadRecord, next: boolean) => Promise<void> | void;
}) {
  const [notes, setNotes] = useState(lead.humanNotes ?? "");
  const [activeTab, setActiveTab] = useState<LeadDetailTab>(initialTab);
  const [confirmReject, setConfirmReject] = useState(false);

  useEffect(() => {
    setNotes(lead.humanNotes ?? "");
    setConfirmReject(false);
  }, [lead.id, lead.humanNotes]);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [lead.id, initialTab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const econ = computeDeploymentEconomics(lead.approxWorkers, settings);
  const siteCount = parseSiteCount(lead.cityAndSites);
  const domain = domainFromUrl(lead.website);
  const detailedEvidence = useMemo(() => buildDetailedEvidenceItems(lead), [lead]);
  const oppReport = useMemo(() => buildDeploymentOpportunityReport(lead, settings), [lead, settings]);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/35 backdrop-blur-[1px]" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Business details for ${lead.companyName}`}
        className="flex h-full w-full max-w-2xl flex-col border-l bg-surface shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Clean Company Profile Header */}
        <div className="border-b bg-slate-50/70 px-6 py-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3.5 min-w-0">
              <div
                aria-hidden
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-tint text-[15px] font-semibold text-cobalt"
              >
                {companyInitials(lead.companyName)}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="tabular-nums text-[12px] font-medium text-slate-500">#{lead.rank}</span>
                  <span className="pill pill-neutral">{lead.industry}</span>
                  <span className={`pill ${readinessPill(lead.readinessClass)}`}>{formatReadinessLabel(lead.readinessClass)}</span>
                </div>
                <h2 className="mt-1 text-xl font-semibold text-ink">{lead.companyName}</h2>
                <p className="text-[13px] text-slate-600">
                  {lead.businessType} · {lead.address || lead.cityAndSites}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-3 text-[12.5px]">
                  {lead.website && (
                    <a href={lead.website} target="_blank" rel="noopener noreferrer" className="font-medium text-cobalt hover:underline">
                      {domain || "Website"} ↗
                    </a>
                  )}
                  {lead.mapsUrl && (
                    <a href={lead.mapsUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-cobalt hover:underline">
                      Google Maps ↗
                    </a>
                  )}
                  {onTogglePriorityList && (
                    <button
                      type="button"
                      onClick={() => onTogglePriorityList(lead, !lead.inPriorityList)}
                      className="font-medium text-amber-800 hover:underline"
                    >
                      {lead.inPriorityList ? "★ Priority" : "☆ Add to priority list"}
                    </button>
                  )}
                </div>
              </div>
            </div>
            <button onClick={onClose} className="btn-secondary shrink-0 px-3 py-1.5 text-[12.5px]">
              Close
            </button>
          </div>

          {/* 3 Simple Readout Cards */}
          <div className="mt-4 grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border bg-surface px-3 py-2.5">
              <div className="text-[11.5px] font-medium text-slate-500">How Good a Match?</div>
              <div className="mt-0.5 tabular-nums text-[16px] font-semibold text-ink">{lead.totalScore}/100</div>
            </div>
            <div className="rounded-xl border bg-surface px-3 py-2.5">
              <div className="text-[11.5px] font-medium text-slate-500">Information Quality</div>
              <div className="mt-0.5 text-[14px] font-semibold text-ink">{formatConfidenceLabel(lead.confidenceLevel)}</div>
            </div>
            <div className="rounded-xl border bg-surface px-3 py-2.5">
              <div className="text-[11.5px] font-medium text-slate-500">Ready to Work With?</div>
              <div className="mt-0.5 text-[13.5px] font-semibold text-emerald-700">{formatReadinessLabel(lead.readinessClass)}</div>
            </div>
          </div>

          {/* Clean Profile Tabs */}
          <div className="mt-4 flex flex-wrap gap-1.5">
            {(
              [
                ["intel", "Business Details"],
                ["opportunity", "Why Work With Them"],
                ["evidence", `Where We Found This (${detailedEvidence.length})`],
                ["pitch", "Talking Points"],
                ["audit", `Notes & Changes (${lead.auditLogs.length})`],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setActiveTab(k)}
                className={`rounded-full px-3 py-1 text-[12.5px] font-medium transition ${
                  activeTab === k ? "bg-cobalt text-white" : "border bg-surface text-slate-600 hover:text-ink"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6 text-[13.5px]">
          {lead.privacyFlags.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-[12.5px] text-amber-900">
              <div className="font-semibold">Privacy &amp; Consent Reminder</div>
              <ul className="mt-1 space-y-1">
                {lead.privacyFlags.map((flag, i) => (
                  <li key={i}>• {flag}</li>
                ))}
              </ul>
            </div>
          )}

          {activeTab === "intel" && (
            <>
              <div className="rounded-2xl border border-indigo-200 bg-tint/70 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[12.5px] font-semibold text-cobalt">Why Human Archive Should Consider Recording Here</div>
                  <button
                    type="button"
                    onClick={() => setActiveTab("opportunity")}
                    className="text-[12px] font-medium text-cobalt hover:underline"
                  >
                    See full breakdown →
                  </button>
                </div>
                <p className="mt-1.5 text-[13px] leading-relaxed text-slate-700">{oppReport.summary}</p>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="rounded-xl border bg-slate-50/70 p-3.5">
                  <div className="text-[11.5px] font-medium text-slate-500">What workers do there</div>
                  <p className="mt-1 text-ink">{lead.handsOnWork}</p>
                </div>
                <div className="rounded-xl border bg-slate-50/70 p-3.5">
                  <div className="text-[11.5px] font-medium text-slate-500">Locations &amp; size</div>
                  <div className="mt-1 font-medium text-ink">
                    {lead.verifiedBranches ?? siteCount} confirmed site{(lead.verifiedBranches ?? siteCount) > 1 ? "s" : ""} in {lead.city}
                  </div>
                  <div className="mt-1 text-[12px] text-slate-600">
                    {lead.businessStructure === "independent"
                      ? "Independent business (usually quick owner approval)"
                      : lead.businessStructure === "regional_chain"
                        ? "Multi-branch business (could expand across sites)"
                        : "Larger organization (may need management approval)"}
                  </div>
                </div>
              </div>

              {/* Possible Recording Hours (Clearly Marked Estimate) */}
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[12.5px] font-semibold text-emerald-900">Possible Recording Opportunity</div>
                  <span className="pill pill-warn">Estimate</span>
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-3 sm:grid-cols-4 tabular-nums">
                  <div>
                    <div className="text-[11.5px] text-slate-500">Est. Workers</div>
                    <div className="font-semibold text-ink">~{econ.estimatedWorkerCount}</div>
                  </div>
                  <div>
                    <div className="text-[11.5px] text-slate-500">Hands-on Team</div>
                    <div className="font-semibold text-ink">~{econ.eligibleWorkerCount}</div>
                  </div>
                  <div>
                    <div className="text-[11.5px] text-slate-500">Possible Hours</div>
                    <div className="font-semibold text-emerald-800">~{econ.estimatedRecordingHours} hrs</div>
                  </div>
                  <div>
                    <div className="text-[11.5px] text-slate-500">Example Payout</div>
                    <div className="font-semibold text-emerald-800">₹{econ.illustrativeSitePayoutINR.toLocaleString("en-IN")}</div>
                  </div>
                </div>
                <p className="mt-2 text-[12px] text-slate-600">
                  Based on {lead.approxWorkers}. Exact headcount and payout depend on who is available on shoot days.
                </p>
              </div>

              {/* Primary & Backup Contact */}
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="rounded-xl border p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[12px] font-medium text-slate-500">Best Person to Contact</div>
                    <span className={`pill ${lead.primaryVerifyStatus === "Verified" ? "pill-ok" : lead.primaryVerifyStatus === "Partially verified" ? "pill-warn" : "pill-neutral"}`}>
                      {formatContactStatusLabel(lead.primaryVerifyStatus)}
                    </span>
                  </div>
                  <p className="mt-1.5 font-medium text-ink break-words">{lead.personToContact}</p>
                  {lead.phone && <p className="mt-1 text-[12px] text-slate-600">Phone: {lead.phone}</p>}
                  {lead.primarySource && <p className="mt-0.5 text-[11.5px] text-slate-500">Found on: {lead.primarySource}</p>}
                </div>
                <div className="rounded-xl border p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[12px] font-medium text-slate-500">Backup Contact</div>
                    <span className="pill pill-neutral">{formatContactStatusLabel(lead.backupVerifyStatus)}</span>
                  </div>
                  <p className="mt-1.5 text-slate-700 break-words">{lead.backupContact}</p>
                </div>
              </div>

              {/* What Still Needs to Be Checked */}
              {oppReport.missingInformation.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5">
                  <div className="text-[12px] font-semibold text-amber-900">What Still Needs to Be Checked</div>
                  <ul className="mt-1 space-y-1 text-[12.5px] text-amber-900">
                    {oppReport.missingInformation.map((item, idx) => (
                      <li key={idx}>• {item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* How Good a Match? Breakdown */}
              <div className="rounded-2xl border bg-slate-50/70 p-4 space-y-2.5">
                <div className="text-[12.5px] font-semibold text-ink">How Good a Match? ({lead.totalScore}/100)</div>
                {(lead.scoreBreakdown?.criteria ?? []).map((c) => (
                  <div key={c.id}>
                    <div className="flex items-center justify-between text-[12.5px]">
                      <span className="font-medium text-ink">{formatCriterionLabel(c.id)}</span>
                      <span className="tabular-nums font-semibold text-ink">
                        {c.points}/{c.max}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200">
                      <div className="h-full rounded-full bg-cobalt" style={{ width: `${Math.round((c.points / Math.max(1, c.max)) * 100)}%` }} />
                    </div>
                    <p className="mt-0.5 text-[11.5px] text-slate-600">{c.reason}</p>
                  </div>
                ))}
              </div>
            </>
          )}

          {activeTab === "opportunity" && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-indigo-200 bg-tint/60 p-4">
                <div className="text-[12px] font-semibold text-cobalt">Summary</div>
                <h3 className="mt-0.5 text-base font-semibold text-ink">Why Human Archive Should Work With {oppReport.companyName}</h3>
                <p className="mt-2 text-[13px] leading-relaxed text-slate-700">{oppReport.summary}</p>
              </div>

              <div className="rounded-2xl border p-4">
                <div className="text-[12.5px] font-semibold text-ink">Three Best Reasons to Approach</div>
                <ul className="mt-2 space-y-2 text-[13px] text-slate-700">
                  {oppReport.threeStrongestReasons.map((reason, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="tabular-nums font-semibold text-emerald-700">{i + 1}.</span>
                      <span>{reason}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="rounded-2xl border bg-slate-50/70 p-4">
                  <div className="text-[12.5px] font-semibold text-ink">Best Tasks to Film</div>
                  <ul className="mt-2 space-y-1 text-[13px] text-slate-700">
                    {oppReport.mostUsefulHandsOnTasks.map((task, i) => (
                      <li key={i}>• {task}</li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[12.5px] font-semibold text-emerald-900">Estimated Workers</div>
                    <span className="pill pill-warn">Estimate</span>
                  </div>
                  <div className="mt-1.5 tabular-nums text-xl font-semibold text-emerald-800">
                    ~{oppReport.estimatedEligibleWorkers.eligibleWorkers} hands-on{" "}
                    <span className="text-[12px] font-normal text-slate-600">(of ~{oppReport.estimatedEligibleWorkers.estimatedTotalWorkers} total)</span>
                  </div>
                  <p className="mt-1 text-[11.5px] text-slate-600">{oppReport.estimatedEligibleWorkers.backingNote}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="rounded-2xl border p-4">
                  <div className="text-[12.5px] font-semibold text-emerald-800">What Works in Our Favour</div>
                  <ul className="mt-2 space-y-1.5 text-[12.5px] text-slate-700">
                    {oppReport.potentialDeploymentAdvantages.map((adv, i) => (
                      <li key={i}>✓ {adv}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-2xl border p-4">
                  <div className="text-[12.5px] font-semibold text-amber-800">Things to Watch Out For</div>
                  <ul className="mt-2 space-y-1.5 text-[12.5px] text-slate-700">
                    {oppReport.likelyOperationalObstacles.map((obs, i) => (
                      <li key={i}>• {obs}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="rounded-2xl border bg-slate-50/70 p-4">
                  <div className="text-[12px] font-semibold text-ink">How Easy Is Approval?</div>
                  <p className="mt-1 text-[13px] text-slate-700">{oppReport.decisionMakingComplexity}</p>
                </div>
                <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4">
                  <div className="text-[12px] font-semibold text-amber-900">Still Needs Checking</div>
                  <ul className="mt-1 space-y-1 text-[12.5px] text-amber-900">
                    {oppReport.missingInformation.map((gap, i) => (
                      <li key={i}>• {gap}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="rounded-2xl border p-4 space-y-2">
                <div className="text-[12px] font-semibold text-ink">Suggested Pitch</div>
                <p className="text-[13px] leading-relaxed text-slate-700">{oppReport.recommendedPitch}</p>
                <div className="border-t pt-2.5">
                  <div className="text-[12px] font-semibold text-cobalt">Suggested Next Step</div>
                  <p className="mt-0.5 font-medium text-ink">{oppReport.recommendedNextAction}</p>
                </div>
              </div>
            </div>
          )}

          {activeTab === "evidence" && (
            <div className="space-y-4">
              <div className="rounded-2xl border bg-slate-50/70 p-4">
                <div className="flex items-center justify-between">
                  <div className="text-[13px] font-semibold text-ink">Information Quality</div>
                  <span className={`pill ${lead.confidenceLevel === "High" ? "pill-ok" : lead.confidenceLevel === "Medium" ? "pill-warn" : "pill-bad"}`}>
                    {formatConfidenceLabel(lead.confidenceLevel)} ({lead.confidenceScore}/100)
                  </span>
                </div>
                <p className="mt-1 text-[12.5px] text-slate-600">
                  {lead.confidenceLevel === "Low"
                    ? "We haven't found enough reliable information yet. Please check this business before contacting them."
                    : "Confirmed facts from public listings are separated clearly from rough estimates."}
                </p>
              </div>

              <div className="rounded-2xl border p-4">
                <div className="text-[12.5px] font-semibold text-ink mb-2.5">Where Each Piece of Information Came From</div>
                <div className="divide-y">
                  {detailedEvidence.map((ev, i) => (
                    <div key={i} className="py-3 first:pt-1 last:pb-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-ink">{ev.field}</span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`pill ${ev.factType === "Exact fact" ? "pill-ok" : ev.factType === "Estimate" ? "pill-warn" : "pill-bad"}`}>
                            {ev.factType === "Exact fact" ? "Confirmed fact" : ev.factType === "Estimate" ? "Estimate" : "Missing"}
                          </span>
                          <span className={`pill ${verificationBadgeTone(ev.verificationStatus, ev.status)}`}>
                            {formatEvidenceStatusLabel(ev.verificationStatus, ev.status)}
                          </span>
                        </div>
                      </div>
                      <p className="mt-1 font-medium text-slate-800">{ev.claim}</p>
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[12px] text-slate-500">
                        <span>
                          Source: <b className="font-medium text-slate-700">{ev.source}</b> ({ev.sourceType || "Listing"})
                          {ev.sourceUrl && (
                            <a href={ev.sourceUrl} target="_blank" rel="noopener noreferrer" className="ml-1.5 text-cobalt hover:underline">
                              Open link ↗
                            </a>
                          )}
                        </span>
                        <span>Checked on {ev.discoveredAt || lead.createdAt.slice(0, 10)}</span>
                      </div>
                      <div className="mt-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[12px] text-slate-600">
                        {ev.supportingText === "Evidence unavailable" ? "No supporting note found yet." : ev.supportingText || "No supporting note found yet."}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === "pitch" && (
            <div className="space-y-4">
              {lead.valueProp && (
                <>
                  <div className="rounded-2xl border bg-slate-50/70 p-4">
                    <div className="text-[12px] font-semibold text-ink">How to Introduce Human Archive</div>
                    <p className="mt-1.5 text-slate-800 leading-relaxed">{lead.valueProp.openingPitch}</p>
                  </div>

                  <div className="rounded-2xl border p-4">
                    <div className="text-[12px] font-semibold text-ink">Common Questions &amp; Simple Answers</div>
                    <div className="mt-2.5 space-y-3">
                      {lead.valueProp.objections.map((obj, i) => (
                        <div key={i} className="rounded-xl bg-slate-50 p-3">
                          <div className="font-medium text-ink">{obj.objection}</div>
                          <p className="mt-1 text-[12.5px] text-slate-700">{obj.response}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}

              <div className="rounded-2xl border p-4">
                <div className="text-[12px] font-semibold text-ink">Suggested First Message ({lead.firstChannel})</div>
                <pre className="mt-2 whitespace-pre-wrap rounded-xl bg-slate-50 p-3 font-sans text-[12.5px] text-ink">
                  {lead.openingOutreach}
                </pre>
              </div>
            </div>
          )}

          {activeTab === "audit" && (
            <div className="space-y-4">
              <div className="rounded-2xl border bg-slate-50/70 p-4 space-y-3">
                <div className="text-[12.5px] font-semibold text-ink">Confirm or Update Status</div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onConfirmBusiness(lead.id)}
                    className={`rounded-xl border px-3 py-1.5 text-[12.5px] font-medium ${
                      lead.humanConfirmedBusiness ? "border-emerald-300 bg-emerald-100 text-emerald-900" : "bg-surface hover:bg-emerald-50"
                    }`}
                  >
                    {lead.humanConfirmedBusiness ? "Business Confirmed ✓" : "Confirm Business"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onConfirmContact(lead.id)}
                    className={`rounded-xl border px-3 py-1.5 text-[12.5px] font-medium ${
                      lead.humanConfirmedContact ? "border-emerald-300 bg-emerald-100 text-emerald-900" : "bg-surface hover:bg-emerald-50"
                    }`}
                  >
                    {lead.humanConfirmedContact ? "Contact Confirmed ✓" : "Confirm Contact"}
                  </button>
                  {!confirmReject ? (
                    <button
                      type="button"
                      onClick={() => setConfirmReject(true)}
                      className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-[12.5px] font-medium text-rose-800 hover:bg-rose-100"
                    >
                      {lead.humanDisqualified ? "Marked Not a Fit" : "Mark Not a Fit"}
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-2.5 py-1">
                      <span className="text-[12px] text-rose-900">Stop contacting them?</span>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmReject(false);
                          void onRejectBusiness(lead.id);
                        }}
                        className="rounded-lg bg-rose-600 px-2 py-0.5 text-[11.5px] font-medium text-white"
                      >
                        Yes
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmReject(false)}
                        className="rounded-lg px-2 py-0.5 text-[11.5px] text-slate-600"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>

                <label className="block text-[12.5px] font-medium text-ink">
                  Team Notes
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Add call notes, shift timings, or privacy reminders..."
                    className="mt-1 w-full rounded-xl border px-3 py-2 text-[12.5px]"
                  />
                </label>
                <button type="button" onClick={() => onSaveHumanNotes(lead.id, notes)} className="btn-secondary px-3.5 py-1.5 text-[12.5px]">
                  Save Notes
                </button>
              </div>

              <div className="rounded-2xl border p-4">
                <div className="text-[12.5px] font-semibold text-ink">Messages Sent</div>
                {lead.outreachLogs.length === 0 ? (
                  <p className="mt-2 text-[12.5px] text-slate-500">No messages sent yet.</p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {lead.outreachLogs.map((log, i) => (
                      <li key={i} className="rounded-xl bg-slate-50 p-2.5 text-[12px]">
                        <div className="flex justify-between font-medium">
                          <span>{log.channel}</span>
                          <span className="text-[11px] text-slate-500">{new Date(log.at).toLocaleString()}</span>
                        </div>
                        <div className="mt-0.5 text-slate-700">{log.note}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-2xl border p-4">
                <div className="text-[12.5px] font-semibold text-ink">Team Change History</div>
                {lead.auditLogs.length === 0 ? (
                  <p className="mt-2 text-[12.5px] text-slate-500">No manual edits yet.</p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {lead.auditLogs.map((a) => (
                      <li key={a.id} className="rounded-xl bg-slate-50 p-2.5 text-[12px]">
                        <div className="flex justify-between font-medium text-ink">
                          <span>Updated: {a.field}</span>
                          <span className="text-[11px] text-slate-500">{new Date(a.createdAt).toLocaleString()}</span>
                        </div>
                        <div className="mt-1 text-slate-600">
                          <span className="line-through text-rose-700">{a.previousValue || "(empty)"}</span> →{" "}
                          <span className="font-medium text-emerald-700">{a.updatedValue}</span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">{a.reason}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t bg-slate-50 px-6 py-3.5">
          <span className="text-[12.5px] text-slate-500">
            Status: <b className="text-ink">{formatPipelineStageLabel(lead.pipelineStage)}</b>
          </span>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenOutreach(lead);
            }}
            className="btn-accent px-4 py-2 text-[13px]"
          >
            Contact This Business →
          </button>
        </div>
      </div>
    </div>
  );
}
