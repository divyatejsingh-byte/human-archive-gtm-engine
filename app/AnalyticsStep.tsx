"use client";

import { useMemo, useState } from "react";
import { buildDemoHealthcare5Leads, buildDemoHealthcareRejectedLeads } from "@/lib/demo-healthcare-5";
import { buildSecondIndustryValidationReport } from "@/lib/ha-intelligence";
import { formatContactStatusLabel, formatReadinessLabel } from "@/lib/ha-labels";
import type { ApiUsageReport, DiscoveryRunRecord, LearnedRuleRecord, LeadRecord, PipelineStage } from "@/lib/ha-types";
import LearnedRulesCard from "./LearnedRulesCard";

export default function AnalyticsStep({
  demo,
  leads,
  runs,
  learnedRules,
  busyRuleId,
  duplicatesRemoved,
  rejectedCount,
  telemetry,
  onToggleRule,
  onSwitchToHealthcareDemo,
}: {
  demo: boolean;
  leads: LeadRecord[];
  runs: DiscoveryRunRecord[];
  learnedRules: LearnedRuleRecord[];
  busyRuleId?: string | null;
  duplicatesRemoved: number;
  rejectedCount: number;
  telemetry: ApiUsageReport | null;
  onToggleRule: (ruleId: string, nextActive: boolean) => Promise<void> | void;
  onSwitchToHealthcareDemo?: () => void;
}) {
  const [cityFilter, setCityFilter] = useState("All");
  const [industryFilter, setIndustryFilter] = useState("All");
  const [dateRange, setDateRange] = useState<"all" | "7d" | "30d">("all");
  const [showDiagnostics, setShowDiagnostics] = useState(false);

  const cities = useMemo(() => ["All", ...Array.from(new Set(leads.map((l) => l.city).filter(Boolean)))], [leads]);
  const industries = useMemo(() => ["All", ...Array.from(new Set(leads.map((l) => l.industry).filter(Boolean)))], [leads]);

  const filtered = useMemo(() => {
    const now = Date.now();
    return leads.filter((l) => {
      if (cityFilter !== "All" && l.city !== cityFilter) return false;
      if (industryFilter !== "All" && l.industry !== industryFilter) return false;
      if (dateRange !== "all") {
        const ageDays = (now - new Date(l.createdAt).getTime()) / 86400000;
        if (dateRange === "7d" && ageDays > 7) return false;
        if (dateRange === "30d" && ageDays > 30) return false;
      }
      return true;
    });
  }, [leads, cityFilter, industryFilter, dateRange]);

  const metrics = useMemo(() => {
    let selected = 0;
    let disqualified = rejectedCount;
    let verifiedBusinesses = 0;
    let contactsConfirmed = 0;
    let emailsFound = 0;
    let goodInfo = 0;
    let sent = 0;
    let failed = 0;
    let replied = 0;
    let promisingOpportunities = 0;
    let followUps = 0;
    let needsCheck = 0;
    const stageCounts: Record<PipelineStage, number> = {
      discovered: 0,
      qualified: 0,
      verified: 0,
      outreach_ready: 0,
      contacted: 0,
      replied: 0,
      interested: 0,
      meeting: 0,
      deployment_opportunity: 0,
      disqualified: 0,
    };

    for (const l of filtered) {
      stageCounts[l.pipelineStage] = (stageCounts[l.pipelineStage] ?? 0) + 1;
      if (l.humanDisqualified || l.readinessClass === "DISQUALIFIED" || l.pipelineStage === "disqualified") {
        disqualified++;
      } else if (l.totalScore >= 50) {
        selected++;
      }
      if (l.humanConfirmedBusiness || l.website || l.mapsUrl) verifiedBusinesses++;
      if (l.primaryVerifyStatus === "Verified" || l.humanConfirmedContact) contactsConfirmed++;
      if (l.primaryEmail) emailsFound++;
      if (l.confidenceLevel === "High") goodInfo++;
      for (const log of l.outreachLogs) {
        if (log.status === "sent" && log.channel !== "system") sent++;
        if (log.status === "error") failed++;
      }
      if (l.repliedAt || l.cadenceStatus === "replied") replied++;
      if (
        l.readinessClass === "READY NOW" ||
        l.pipelineStage === "interested" ||
        l.pipelineStage === "meeting" ||
        l.pipelineStage === "deployment_opportunity" ||
        (l.replyIntent?.startsWith("positive_") ?? false)
      ) {
        promisingOpportunities++;
      }
      if (l.cadenceStatus === "active" && l.nextFollowUpAt) followUps++;
      if (l.confidenceLevel === "Low" || !l.checkedByYou) needsCheck++;
    }

    return {
      discovered: filtered.length,
      duplicatesRemoved,
      selected,
      disqualified,
      verifiedBusinesses,
      contactsConfirmed,
      emailsFound,
      goodInfo,
      sent,
      failed,
      replied,
      promisingOpportunities,
      followUps,
      needsCheck,
      funnel: [
        { label: "Businesses found", count: filtered.length },
        { label: "Selected as a good match", count: selected },
        { label: "Contact confirmed", count: contactsConfirmed },
        { label: "Message sent", count: filtered.filter((l) => !!l.emailSentAt || !!l.linkedinDmSentAt || l.pipelineStage === "contacted").length },
        { label: "Replied", count: replied },
        { label: "Interested / Opportunity", count: stageCounts.interested + stageCounts.meeting + stageCounts.deployment_opportunity },
      ],
    };
  }, [filtered, duplicatesRemoved, rejectedCount]);

  const maxFunnel = Math.max(1, metrics.funnel[0]?.count ?? 1);
  const healthcareValidation = useMemo(
    () => buildSecondIndustryValidationReport(buildDemoHealthcare5Leads(), buildDemoHealthcareRejectedLeads()),
    [],
  );

  return (
    <div className="page space-y-6">
      {/* Simple Filters */}
      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="text-[13px] font-medium text-ink">Filter Progress</div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={cityFilter} onChange={(e) => setCityFilter(e.target.value)} aria-label="Filter by city" className="rounded-xl border px-3 py-1.5 text-[12.5px]">
            {cities.map((c) => (
              <option key={c} value={c}>
                {c === "All" ? "All cities" : c}
              </option>
            ))}
          </select>
          <select value={industryFilter} onChange={(e) => setIndustryFilter(e.target.value)} aria-label="Filter by industry" className="rounded-xl border px-3 py-1.5 text-[12.5px]">
            {industries.map((ind) => (
              <option key={ind} value={ind}>
                {ind === "All" ? "All industries" : ind}
              </option>
            ))}
          </select>
          <select value={dateRange} onChange={(e) => setDateRange(e.target.value as typeof dateRange)} aria-label="Filter by date" className="rounded-xl border px-3 py-1.5 text-[12.5px]">
            <option value="all">All time</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
          </select>
        </div>
      </div>

      {/* 6 Primary Business Metrics (Single Clean Strip) */}
      <section className="card grid grid-cols-2 divide-y sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0">
        {[
          ["Businesses found", metrics.discovered],
          ["Businesses selected", metrics.selected],
          ["Contacts confirmed", metrics.contactsConfirmed],
          ["Messages sent", metrics.sent],
          ["Replies received", metrics.replied],
          ["Promising opportunities", metrics.promisingOpportunities],
        ].map(([label, val]) => (
          <div key={String(label)} className="px-4 py-4">
            <div className="text-[12px] font-medium text-slate-500">{label}</div>
            <div className="mt-1 tabular-nums text-2xl font-semibold text-ink">{val}</div>
          </div>
        ))}
      </section>

      {/* Clean Progress Breakdown */}
      <section className="card p-6">
        <h2 className="text-base font-semibold text-ink">Outreach Progress</h2>
        <p className="mt-0.5 text-[13px] text-slate-500">How many businesses move from initial search to genuine conversation.</p>
        <div className="mt-5 space-y-3.5">
          {metrics.funnel.map((stage) => {
            const pct = Math.round((stage.count / maxFunnel) * 100);
            return (
              <div key={stage.label} className="grid grid-cols-12 items-center gap-3 text-[13px]">
                <div className="col-span-5 sm:col-span-4 font-medium text-slate-700">{stage.label}</div>
                <div className="col-span-5 sm:col-span-7">
                  <div className="h-3 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-cobalt transition-all" style={{ width: `${Math.max(pct, stage.count > 0 ? 3 : 0)}%` }} />
                  </div>
                </div>
                <div className="col-span-2 sm:col-span-1 text-right tabular-nums font-semibold text-ink">{stage.count}</div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Active Learned Rules Card */}
      <LearnedRulesCard rules={learnedRules} busyRuleId={busyRuleId} onToggleRule={onToggleRule} />

      {/* Secondary Diagnostics Drawer (How the Tool Is Performing + API Usage/Costs + Healthcare Check) */}
      <section className="card overflow-hidden">
        <button
          type="button"
          onClick={() => setShowDiagnostics((v) => !v)}
          aria-expanded={showDiagnostics}
          className="flex w-full items-center justify-between gap-3 bg-slate-50/80 px-5 py-4 text-left transition hover:bg-slate-100/70"
        >
          <div>
            <div className="text-[14px] font-semibold text-ink">Diagnostics: How the Tool Is Performing &amp; API Usage</div>
            <div className="text-[12.5px] text-slate-500">
              Detailed search stats, provider request counts, estimated API costs, and sample Healthcare test report
            </div>
          </div>
          <span className="text-[12.5px] font-medium text-cobalt">{showDiagnostics ? "Hide ▲" : "Open ▼"}</span>
        </button>

        {showDiagnostics && (
          <div className="border-t p-6 space-y-6">
            {/* Additional Tool Counts */}
            <div>
              <h3 className="text-[13.5px] font-semibold text-ink mb-3">How the Tool Is Performing</h3>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  ["Duplicates removed", metrics.duplicatesRemoved],
                  ["Not selected", metrics.disqualified],
                  ["Verified locations", metrics.verifiedBusinesses],
                  ["Emails found", metrics.emailsFound],
                  ["Good information", metrics.goodInfo],
                  ["Follow-ups scheduled", metrics.followUps],
                  ["Failed sends", metrics.failed],
                  ["Needs team check", metrics.needsCheck],
                ].map(([lbl, v]) => (
                  <div key={String(lbl)} className="rounded-xl border bg-slate-50/70 px-3.5 py-2.5">
                    <div className="text-[11.5px] text-slate-500">{lbl}</div>
                    <div className="mt-0.5 tabular-nums text-lg font-semibold text-ink">{v}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* API Usage & Estimated Costs */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-[13.5px] font-semibold text-ink">API Usage &amp; Estimated Costs</h3>
                  <p className="text-[12px] text-slate-500">
                    Actual billing data is separated from estimated unit costs. No usage figures are invented.
                  </p>
                </div>
                <span className={`pill ${demo ? "pill-warn" : telemetry?.totals.totalRequests ? "pill-ok" : "pill-neutral"}`}>
                  {demo ? "Sample Data ($0.00 live usage)" : `${telemetry?.totals.totalRequests ?? 0} requests logged`}
                </span>
              </div>

              {!telemetry || telemetry.totals.totalRequests === 0 ? (
                <div className="rounded-xl border border-dashed bg-slate-50/70 p-4 text-[13px] text-slate-600">
                  {demo
                    ? "Sample Data mode runs offline with zero external API calls."
                    : "No live API requests have been logged yet. Run a live search or test a connection in Settings to see request counts and estimated costs."}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 tabular-nums">
                    <div className="rounded-xl border bg-slate-50/70 p-3">
                      <div className="text-[11.5px] text-slate-500">Requests (Ok / Failed)</div>
                      <div className="mt-0.5 font-semibold text-ink">
                        {telemetry.totals.totalRequests} ({telemetry.totals.totalSuccesses} / {telemetry.totals.totalFailures})
                      </div>
                    </div>
                    <div className="rounded-xl border bg-slate-50/70 p-3">
                      <div className="text-[11.5px] text-slate-500">Retries · Avg Speed</div>
                      <div className="mt-0.5 font-semibold text-ink">
                        {telemetry.totals.totalRetries} · {telemetry.totals.avgDurationMs} ms
                      </div>
                    </div>
                    <div className="rounded-xl border bg-slate-50/70 p-3">
                      <div className="text-[11.5px] text-slate-500">Actual Provider Billing</div>
                      <div className="mt-0.5 font-semibold text-ink">
                        {telemetry.totals.actualCostUsd !== null ? `$${telemetry.totals.actualCostUsd.toFixed(4)}` : "Unavailable"}
                      </div>
                    </div>
                    <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
                      <div className="text-[11.5px] text-amber-800">Estimated Cost</div>
                      <div className="mt-0.5 font-semibold text-amber-900">
                        ${telemetry.totals.estimatedCostUsd.toFixed(4)}
                      </div>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-xl border">
                    <table className="w-full border-collapse text-left text-[12px]">
                      <thead className="border-b bg-slate-50">
                        <tr>
                          <th className="px-3.5 py-2.5">Service</th>
                          <th className="px-3.5 py-2.5">Requests (Ok / Fail)</th>
                          <th className="px-3.5 py-2.5">Retries</th>
                          <th className="px-3.5 py-2.5">Avg Time</th>
                          <th className="px-3.5 py-2.5">Actual Cost</th>
                          <th className="px-3.5 py-2.5">Estimated Cost</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y tabular-nums">
                        {telemetry.providers.map((p) => (
                          <tr key={p.provider}>
                            <td className="px-3.5 py-2 font-medium text-ink">{p.label}</td>
                            <td className="px-3.5 py-2">
                              {p.requests} ({p.successes} / {p.failures})
                            </td>
                            <td className="px-3.5 py-2">{p.retries}</td>
                            <td className="px-3.5 py-2">{p.avgDurationMs} ms</td>
                            <td className="px-3.5 py-2 text-slate-500">{p.actualCostUsd !== null ? `$${p.actualCostUsd.toFixed(4)}` : "Unavailable"}</td>
                            <td className="px-3.5 py-2 font-semibold text-amber-800">${p.estimatedCostUsd.toFixed(4)} (Est.)</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            {/* Healthcare 5-Business Sample Validation */}
            <div className="space-y-3 border-t pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-[13.5px] font-semibold text-ink">
                    Second-Industry Check: Healthcare &amp; Pharmacy Sample ({healthcareValidation.cities})
                  </h3>
                  <p className="text-[12px] text-amber-800">
                    Sample test data only (not live search results) showing how back-office lab checks and patient-privacy safeguards work.
                  </p>
                </div>
                {onSwitchToHealthcareDemo && (
                  <button type="button" onClick={onSwitchToHealthcareDemo} className="btn-secondary px-3 py-1.5 text-[12px]">
                    Open Healthcare Sample →
                  </button>
                )}
              </div>

              <div className="overflow-x-auto rounded-xl border">
                <table className="w-full border-collapse text-left text-[12px]">
                  <thead className="border-b bg-slate-50">
                    <tr>
                      <th className="px-3 py-2">Business</th>
                      <th className="px-3 py-2">Hands-on Tasks</th>
                      <th className="px-3 py-2">Contact Status</th>
                      <th className="px-3 py-2">Ready?</th>
                      <th className="px-3 py-2">Privacy Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {healthcareValidation.businesses.map((b) => (
                      <tr key={b.id} className="align-top">
                        <td className="px-3 py-2 font-medium text-ink">{b.companyName}</td>
                        <td className="max-w-[240px] px-3 py-2 text-slate-600">{b.handsOnTasks}</td>
                        <td className="px-3 py-2">{formatContactStatusLabel(b.verificationStatus)}</td>
                        <td className="px-3 py-2">{formatReadinessLabel(b.readinessClass)}</td>
                        <td className="max-w-[240px] px-3 py-2 text-amber-800">{b.privacyFlags[0]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="text-[12px] text-slate-600">
                <b>Not selected ({healthcareValidation.rejected.length}):</b>{" "}
                {healthcareValidation.rejected.map((r) => `${r.companyName} (${r.rejectionReason})`).join(" · ")}
              </div>
            </div>

            {runs.length >= 2 && (
              <div className="border-t pt-4">
                <h3 className="text-[13.5px] font-semibold text-ink mb-2">Recent Searches Summary</h3>
                <div className="overflow-x-auto rounded-xl border">
                  <table className="w-full border-collapse text-left text-[12px]">
                    <thead className="border-b bg-slate-50">
                      <tr>
                        <th className="px-3 py-2">Search</th>
                        <th className="px-3 py-2">Found</th>
                        <th className="px-3 py-2">Duplicates Removed</th>
                        <th className="px-3 py-2">Selected</th>
                        <th className="px-3 py-2">Contacts Confirmed</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y tabular-nums">
                      {runs.slice(0, 5).map((r) => (
                        <tr key={r.id}>
                          <td className="px-3 py-2 font-medium text-ink">
                            {r.industry} · {r.cities}
                          </td>
                          <td className="px-3 py-2">{r.discoveredCount}</td>
                          <td className="px-3 py-2">{r.duplicatesRemoved}</td>
                          <td className="px-3 py-2">{r.qualifiedCount}</td>
                          <td className="px-3 py-2">{r.verifiedCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
