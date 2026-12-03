"use client";

import { useMemo } from "react";
import { computeDeploymentEconomics } from "@/lib/ha-economics";
import { buildMondayActionList } from "@/lib/ha-intelligence";
import {
  companyInitials,
  formatConfidenceLabel,
  formatFollowUpStatus,
  formatReadinessLabel,
} from "@/lib/ha-labels";
import type { AnalyticsSummary, DiscoveryRunRecord, LeadRecord } from "@/lib/ha-types";
import type { LeadDetailTab } from "./LeadDetailPanel";
import type { StepId } from "./steps";

function readinessTone(rc: LeadRecord["readinessClass"]) {
  if (rc === "READY NOW") return "pill-ok";
  if (rc === "HIGH POTENTIAL – NEEDS CONVERSATION") return "pill-brand";
  if (rc === "LONG APPROVAL CYCLE") return "pill-warn";
  if (rc === "DISQUALIFIED") return "pill-bad";
  return "pill-neutral";
}

function confidenceTone(level: LeadRecord["confidenceLevel"]) {
  if (level === "High") return "pill-ok";
  if (level === "Medium") return "pill-warn";
  return "pill-bad";
}

export default function OverviewStep({
  demo,
  leads,
  runs,
  analytics,
  onGoStep,
  onSelectLead,
  onOpenOutreach,
  onMarkContacted,
  onTogglePriorityList,
}: {
  demo: boolean;
  leads: LeadRecord[];
  runs: DiscoveryRunRecord[];
  analytics: AnalyticsSummary;
  onGoStep: (step: StepId) => void;
  onSelectLead: (lead: LeadRecord, tab?: LeadDetailTab) => void;
  onOpenOutreach: (lead: LeadRecord) => void;
  onMarkContacted: (lead: LeadRecord) => Promise<void> | void;
  onTogglePriorityList: (lead: LeadRecord, next: boolean) => Promise<void> | void;
}) {
  const lastRun = runs[0] ?? null;
  const topFive = useMemo(() => buildMondayActionList(leads, 5), [leads]);
  const leadMap = useMemo(() => new Map(leads.map((l) => [l.id, l])), [leads]);

  const worthConsidering = leads.filter(
    (l) => !l.humanDisqualified && l.readinessClass !== "DISQUALIFIED" && l.readinessClass !== "LOW PRIORITY",
  ).length;
  const contactsConfirmed = analytics.verifiedDecisionMakers;
  const contactedCount = leads.filter((l) => !!l.emailSentAt || !!l.linkedinDmSentAt || l.pipelineStage === "contacted").length;
  const needsAttention = leads
    .filter((l) => !l.humanDisqualified && (l.confidenceLevel === "Low" || !l.primaryName || (l.privacyFlags.length > 0 && !l.humanConfirmedBusiness)))
    .slice(0, 4);
  const dueFollowUps = leads
    .filter((l) => l.cadenceStatus === "active" || (l.cadenceStatus === "ready" && l.priority === "High"))
    .slice(0, 4);

  return (
    <div className="page space-y-7">
      {/* Calm Welcome & Clear Action Bar */}
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-ink">
            {leads.length > 0 ? "Good morning — here is where things stand" : "Ready to find businesses to record with"}
          </h2>
          <p className="mt-0.5 text-[13.5px] text-slate-600">
            Find workshops and labs where people do skilled hands-on work, confirm who runs them, and reach out to arrange a 1–2 day visit.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button onClick={() => onGoStep("leads")} className="btn-secondary px-4 py-2 text-[13.5px]">
            View All Businesses ({leads.length})
          </button>
          <button onClick={() => onGoStep("runner")} className="btn-accent px-5 py-2 text-[13.5px]">
            Find Businesses
          </button>
        </div>
      </section>

      {/* Unified 6-Metric Bar (Single Surface, No Wall of Cards) */}
      <section aria-label="Outreach summary" className="card grid grid-cols-2 divide-y sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0">
        {[
          { label: "Businesses found", value: analytics.discovered, sub: leads.length ? "In current list" : "No search yet" },
          { label: "Worth considering", value: worthConsidering, sub: "Good type of work" },
          { label: "Contacts confirmed", value: contactsConfirmed, sub: "Right person found" },
          { label: "Businesses contacted", value: contactedCount, sub: `${analytics.messagesSent} messages sent` },
          { label: "Replies received", value: analytics.repliesReceived, sub: `${analytics.interestedProspects} interested` },
          { label: "Follow-ups due", value: dueFollowUps.length, sub: "Check-ins waiting" },
        ].map((item) => (
          <div key={item.label} className="px-4 py-4">
            <div className="text-[12px] font-medium text-slate-500">{item.label}</div>
            <div className="mt-1 tabular-nums text-2xl font-semibold text-ink">{item.value}</div>
            <div className="mt-0.5 text-[11.5px] text-slate-400">{item.sub}</div>
          </div>
        ))}
      </section>

      {/* Main Content Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* YOUR NEXT STEPS — Top 5 Businesses */}
        <section className="lg:col-span-8 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-ink">Your Next Steps</h2>
              <p className="text-[13px] text-slate-500">Five promising businesses you can reach out to or double-check today.</p>
            </div>
            <button onClick={() => onGoStep("leads")} className="text-[13px] font-medium text-cobalt hover:underline">
              See full list →
            </button>
          </div>

          {topFive.length === 0 ? (
            <div className="card p-10 text-center">
              <h3 className="text-base font-semibold text-ink">No businesses loaded yet</h3>
              <p className="mx-auto mt-1.5 max-w-md text-[13.5px] text-slate-600">
                Start a search to find real local businesses, or switch to Sample Data in the top bar to try the product right away.
              </p>
              <button onClick={() => onGoStep("runner")} className="btn-accent mt-5 px-5 py-2 text-[13.5px]">
                Find Businesses
              </button>
            </div>
          ) : (
            <div className="card divide-y">
              {topFive.map((item) => {
                const lead = leadMap.get(item.leadId);
                if (!lead) return null;
                const econ = computeDeploymentEconomics(lead.approxWorkers);
                return (
                  <article key={item.leadId} className="p-5 transition hover:bg-slate-50/60">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-start gap-3.5 min-w-0 flex-1">
                        <div
                          aria-hidden
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-tint text-[13px] font-semibold text-cobalt"
                        >
                          {companyInitials(item.companyName)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onSelectLead(lead, "intel")}
                              className="text-left text-[15px] font-semibold text-ink hover:text-cobalt hover:underline"
                            >
                              {item.companyName}
                            </button>
                            {item.inPriorityList && <span className="pill pill-brand">Priority</span>}
                            {item.isContacted && <span className="pill pill-ok">Contacted</span>}
                          </div>
                          <div className="mt-0.5 text-[13px] text-slate-500">
                            {item.city} · {item.businessType} · ~{econ.estimatedWorkerCount} workers (est.)
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`pill ${readinessTone(item.deploymentReadiness)}`}>
                          {formatReadinessLabel(item.deploymentReadiness)}
                        </span>
                        <span className={`pill ${confidenceTone(item.confidenceLevel)}`}>
                          {formatConfidenceLabel(item.confidenceLevel)}
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-1 gap-2.5 text-[13px] sm:grid-cols-2 pl-[54px]">
                      <div>
                        <span className="text-[11.5px] font-medium text-slate-400">Why it looks promising</span>
                        <p className="mt-0.5 text-slate-700">{item.whyWorthApproaching}</p>
                      </div>
                      <div>
                        <span className="text-[11.5px] font-medium text-slate-400">Contact person</span>
                        <p className="mt-0.5 text-ink break-words">{item.primaryDecisionMaker}</p>
                        {item.mainRiskOrMissingInfo && (
                          <p className="mt-1 text-[12px] text-amber-800">Note: {item.mainRiskOrMissingInfo}</p>
                        )}
                      </div>
                    </div>

                    <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 pl-[54px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <button type="button" onClick={() => onOpenOutreach(lead)} className="btn-accent px-3.5 py-1.5 text-[12.5px]">
                          {item.isContacted ? "Review Messages" : `Draft ${item.suggestedOutreachChannel} Message`}
                        </button>
                        <button type="button" onClick={() => onSelectLead(lead, "intel")} className="btn-secondary px-3 py-1.5 text-[12.5px]">
                          View Details
                        </button>
                        <button type="button" onClick={() => onSelectLead(lead, "evidence")} className="btn-secondary px-3 py-1.5 text-[12.5px]">
                          Check Sources
                        </button>
                      </div>

                      <div className="flex items-center gap-3 text-[12.5px]">
                        <button
                          type="button"
                          disabled={item.isContacted}
                          onClick={() => onMarkContacted(lead)}
                          className={`font-medium transition ${
                            item.isContacted ? "text-emerald-700 cursor-default" : "text-slate-600 hover:text-ink"
                          }`}
                        >
                          {item.isContacted ? "Marked contacted ✓" : "Mark as contacted"}
                        </button>
                        <button
                          type="button"
                          onClick={() => onTogglePriorityList(lead, !item.inPriorityList)}
                          className={`font-medium transition ${
                            item.inPriorityList ? "text-cobalt" : "text-slate-500 hover:text-ink"
                          }`}
                        >
                          {item.inPriorityList ? "★ Starred" : "☆ Star"}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Quiet Right Sidebar: Needs Attention + Follow-ups + Latest Search */}
        <aside className="lg:col-span-4 space-y-5">
          <div className="card p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-[14px] font-semibold text-ink">Needs Your Attention</h3>
              <button onClick={() => onGoStep("verification")} className="text-[12.5px] font-medium text-cobalt hover:underline">
                Review all
              </button>
            </div>
            {needsAttention.length === 0 ? (
              <p className="mt-2.5 text-[13px] text-slate-500">Everything looks checked and ready.</p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {needsAttention.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-2 rounded-xl bg-amber-50/70 px-3 py-2 text-[12.5px]">
                    <button onClick={() => onSelectLead(a, "evidence")} className="truncate font-medium text-ink hover:underline text-left">
                      {a.companyName}
                    </button>
                    <span className="pill pill-warn shrink-0">
                      {a.privacyFlags.length > 0 && !a.humanConfirmedBusiness
                        ? "Privacy check"
                        : !a.primaryName
                          ? "Missing contact"
                          : "Check details"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="card p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-[14px] font-semibold text-ink">Follow-ups</h3>
              <button onClick={() => onGoStep("followups")} className="text-[12.5px] font-medium text-cobalt hover:underline">
                Open list
              </button>
            </div>
            {dueFollowUps.length === 0 ? (
              <p className="mt-2.5 text-[13px] text-slate-500">No check-ins waiting right now.</p>
            ) : (
              <ul className="mt-3 space-y-2 text-[13px]">
                {dueFollowUps.map((f) => (
                  <li key={f.id} className="flex items-center justify-between gap-2">
                    <button onClick={() => onOpenOutreach(f)} className="truncate text-slate-700 hover:text-ink hover:underline text-left">
                      {f.companyName}
                    </button>
                    <span className="pill pill-neutral shrink-0">{formatFollowUpStatus(f)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="card p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-[14px] font-semibold text-ink">Latest Search</h3>
              <button onClick={() => onGoStep("history")} className="text-[12.5px] font-medium text-cobalt hover:underline">
                History
              </button>
            </div>
            {lastRun ? (
              <div className="mt-2.5 text-[13px]">
                <div className="font-medium text-ink">
                  {lastRun.industry} · {lastRun.cities}
                </div>
                <p className="mt-1 text-[12.5px] text-slate-600">
                  Found {lastRun.discoveredCount} businesses, {lastRun.verifiedCount} with contacts confirmed.
                </p>
              </div>
            ) : (
              <p className="mt-2.5 text-[13px] text-slate-600">
                {demo
                  ? "Using sample data right now. Switch to Live in the top bar whenever you want to search real businesses."
                  : "You haven't run a search yet. Click Find Businesses above to start."}
              </p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
