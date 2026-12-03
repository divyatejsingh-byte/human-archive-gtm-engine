"use client";

import { useMemo, useState } from "react";
import { EXACT_15_COLUMNS, type Priority } from "@/config/human-archive";
import { computeDeploymentEconomics, parseSiteCount } from "@/lib/ha-economics";
import {
  formatConfidenceLabel,
  formatContactStatusLabel,
  formatReadinessLabel,
} from "@/lib/ha-labels";
import type { AppSettingsRecord, LeadRecord, RejectedLeadRecord } from "@/lib/ha-types";
import LeadComparisonModal from "./LeadComparisonModal";

function priorityPill(p: Priority) {
  if (p === "High") return "pill-ok";
  if (p === "Medium") return "pill-warn";
  return "pill-neutral";
}

function confidencePill(level: LeadRecord["confidenceLevel"]) {
  if (level === "High") return "pill-ok";
  if (level === "Medium") return "pill-warn";
  return "pill-bad";
}

function readinessPill(rc: LeadRecord["readinessClass"]) {
  if (rc === "READY NOW") return "pill-ok";
  if (rc === "HIGH POTENTIAL – NEEDS CONVERSATION") return "pill-brand";
  if (rc === "LONG APPROVAL CYCLE") return "pill-warn";
  if (rc === "DISQUALIFIED") return "pill-bad";
  return "pill-neutral";
}

function InlineEditCell({
  value,
  onSave,
}: {
  value: string;
  onSave: (next: string) => Promise<void> | void;
}) {
  const [draft, setDraft] = useState(value);
  const [dirty, setDirty] = useState(false);

  return (
    <input
      type="text"
      value={dirty ? draft : value}
      aria-label="Edited by hand note"
      onChange={(e) => {
        setDraft(e.target.value);
        setDirty(true);
      }}
      onBlur={() => {
        if (dirty && draft.trim() !== value) {
          void onSave(draft.trim() || "No");
        }
        setDirty(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          (e.target as HTMLInputElement).blur();
        }
      }}
      placeholder="No"
      className="w-36 rounded-lg border border-slate-200 bg-surface px-2 py-1 text-[12px] text-ink"
    />
  );
}

export default function RankedPipelineStep({
  leads,
  rejectedLeads,
  settings,
  onToggleChecked,
  onSaveEditedByHand,
  onExportCsv,
  onExportSheets,
  onInspectLead,
  onOpenOutreach,
  onOpenSettings,
  onGoRunner,
}: {
  leads: LeadRecord[];
  rejectedLeads: RejectedLeadRecord[];
  settings: AppSettingsRecord;
  onToggleChecked: (lead: LeadRecord, nextChecked: boolean) => Promise<void> | void;
  onSaveEditedByHand: (lead: LeadRecord, note: string) => Promise<void> | void;
  onExportCsv: () => void;
  onExportSheets: () => void;
  onInspectLead: (lead: LeadRecord) => void;
  onOpenOutreach: (lead: LeadRecord) => void;
  onOpenSettings: () => void;
  onGoRunner: () => void;
}) {
  const [search, setSearch] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<string>("All");
  const [cityFilter, setCityFilter] = useState<string>("All");
  const [industryFilter, setIndustryFilter] = useState<string>("All");
  const [confidenceFilter, setConfidenceFilter] = useState<string>("All");
  const [readinessFilter, setReadinessFilter] = useState<string>("All");
  const [contactFilter, setContactFilter] = useState<string>("All");
  const [auditFilter, setAuditFilter] = useState<"All" | "Checked" | "Unchecked">("All");
  const [sortBy, setSortBy] = useState<"rank" | "fit" | "confidence" | "readiness" | "hours">("rank");
  const [showRejectedDrawer, setShowRejectedDrawer] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [showCompareModal, setShowCompareModal] = useState(false);

  const toggleCompare = (leadId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(leadId)) return prev.filter((id) => id !== leadId);
      if (prev.length >= 5) return prev;
      return [...prev, leadId];
    });
  };

  const compareLeads = useMemo(() => leads.filter((l) => compareIds.includes(l.id)), [leads, compareIds]);

  const cities = useMemo(() => {
    const s = new Set<string>();
    leads.forEach((l) => l.city && s.add(l.city));
    return ["All", ...Array.from(s)];
  }, [leads]);

  const industries = useMemo(() => {
    const s = new Set<string>();
    leads.forEach((l) => l.industry && s.add(l.industry));
    return ["All", ...Array.from(s)];
  }, [leads]);

  const economics = useMemo(() => {
    let totalSites = 0;
    let totalWorkers = 0;
    let totalEligibleWorkers = 0;
    let totalHours = 0;
    let totalPayoutINR = 0;
    let readyCount = 0;

    for (const l of leads) {
      if (l.humanDisqualified) continue;
      const econ = computeDeploymentEconomics(l.approxWorkers, settings);
      totalSites += parseSiteCount(l.cityAndSites);
      totalWorkers += econ.estimatedWorkerCount;
      totalEligibleWorkers += econ.eligibleWorkerCount;
      totalHours += econ.estimatedRecordingHours;
      totalPayoutINR += econ.illustrativeSitePayoutINR;
      if ((l.priority === "High" && l.scoreDecisionSpeed >= 15) || l.readinessClass === "READY NOW") {
        readyCount++;
      }
    }
    return {
      totalSites,
      totalWorkers,
      totalEligibleWorkers,
      totalHours: Math.round(totalHours * 10) / 10,
      totalPayoutINR,
      readyCount,
    };
  }, [leads, settings]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = leads.filter((l) => {
      if (priorityFilter !== "All" && l.priority !== priorityFilter) return false;
      if (cityFilter !== "All" && l.city !== cityFilter) return false;
      if (industryFilter !== "All" && l.industry !== industryFilter) return false;
      if (confidenceFilter !== "All" && l.confidenceLevel !== confidenceFilter) return false;
      if (readinessFilter !== "All" && l.readinessClass !== readinessFilter) return false;
      if (contactFilter !== "All" && l.primaryVerifyStatus !== contactFilter) return false;
      if (auditFilter === "Checked" && !l.checkedByYou) return false;
      if (auditFilter === "Unchecked" && l.checkedByYou) return false;
      if (!q) return true;
      return (
        l.companyName.toLowerCase().includes(q) ||
        l.businessType.toLowerCase().includes(q) ||
        l.cityAndSites.toLowerCase().includes(q) ||
        l.handsOnWork.toLowerCase().includes(q) ||
        l.personToContact.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === "fit") return b.totalScore - a.totalScore;
      if (sortBy === "confidence") return b.confidenceScore - a.confidenceScore;
      if (sortBy === "readiness") return b.readinessScore - a.readinessScore;
      if (sortBy === "hours") return b.estimatedRecordingHours - a.estimatedRecordingHours;
      return (a.rank || 9999) - (b.rank || 9999);
    });
  }, [leads, search, priorityFilter, cityFilter, industryFilter, confidenceFilter, readinessFilter, contactFilter, auditFilter, sortBy]);

  if (leads.length === 0) {
    return (
      <div className="page">
        <div className="card p-12 text-center">
          <h2 className="text-lg font-semibold text-ink">No businesses found yet</h2>
          <p className="mx-auto mt-1.5 max-w-md text-[13.5px] text-slate-600">
            Search for workshops or labs in your target city, or switch to Sample Data in the top bar to see an example list.
          </p>
          <button onClick={onGoRunner} className="btn-accent mt-5 px-5 py-2 text-[13.5px]">
            Find Businesses
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page space-y-5">
      {/* Honest Shortfall Note when fewer than 50 */}
      {leads.length > 0 && leads.length < 50 && (
        <div className="card flex flex-wrap items-center justify-between gap-3 border-amber-200 bg-amber-50/70 px-4 py-3 text-[13px] text-amber-900">
          <span>
            Showing <b>{leads.length} of 50</b> real businesses. We never invent extra rows just to reach 50.
          </span>
          <button onClick={onGoRunner} className="font-semibold underline">
            Search another city or industry →
          </button>
        </div>
      )}

      {/* Clean Unified Capacity Strip */}
      <section className="card grid grid-cols-2 divide-y sm:grid-cols-4 sm:divide-x sm:divide-y-0" aria-label="List summary">
        <div className="px-4 py-3.5">
          <div className="text-[12px] font-medium text-slate-500">Locations</div>
          <div className="mt-1 tabular-nums text-xl font-semibold text-ink">{economics.totalSites}</div>
          <div className="text-[11.5px] text-slate-400">Across {leads.length} businesses</div>
        </div>
        <div className="px-4 py-3.5">
          <div className="text-[12px] font-medium text-slate-500">Estimated Number of Workers</div>
          <div className="mt-1 tabular-nums text-xl font-semibold text-ink">~{economics.totalWorkers.toLocaleString("en-IN")}</div>
          <div className="text-[11.5px] text-slate-400">
            ~{economics.totalEligibleWorkers.toLocaleString("en-IN")} likely hands-on
          </div>
        </div>
        <div className="px-4 py-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-medium text-slate-500">Possible Recording Hours</span>
            <button onClick={onOpenSettings} className="text-[11.5px] font-medium text-cobalt hover:underline">
              Adjust
            </button>
          </div>
          <div className="mt-1 tabular-nums text-xl font-semibold text-emerald-700">~{economics.totalHours.toLocaleString("en-IN")} hrs</div>
          <div className="text-[11.5px] text-slate-400">Est. payout ₹{economics.totalPayoutINR.toLocaleString("en-IN")}</div>
        </div>
        <div className="px-4 py-3.5">
          <div className="text-[12px] font-medium text-slate-500">Ready to Contact</div>
          <div className="mt-1 tabular-nums text-xl font-semibold text-cobalt">{economics.readyCount}</div>
          <div className="text-[11.5px] text-slate-400">High match &amp; fast approval</div>
        </div>
      </section>

      {/* Search, Filters, Compare & Download Bar */}
      <div className="card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search business, task, person, city..."
              className="w-60 rounded-xl border px-3 py-1.5 text-[13px]"
            />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              aria-label="Sort businesses"
              className="rounded-xl border px-2.5 py-1.5 text-[12.5px]"
            >
              <option value="rank">Order: Best overall (#1–N)</option>
              <option value="fit">Order: How good a match?</option>
              <option value="confidence">Order: Information quality</option>
              <option value="readiness">Order: Ready to work with?</option>
              <option value="hours">Order: Estimated hours</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="tabular-nums text-[12.5px] text-slate-500">
              Showing <b className="text-ink">{filtered.length}</b> of {leads.length}
            </span>
            {compareLeads.length > 0 && (
              <div className="flex items-center gap-1.5 rounded-xl border border-cobalt/30 bg-tint px-2.5 py-1">
                <button
                  type="button"
                  disabled={compareLeads.length < 2}
                  onClick={() => setShowCompareModal(true)}
                  className="text-[12px] font-semibold text-cobalt disabled:opacity-50"
                >
                  Compare ({compareLeads.length}/5) →
                </button>
                <button
                  type="button"
                  onClick={() => setCompareIds([])}
                  className="text-[11px] text-slate-500 hover:text-ink"
                  aria-label="Clear selected businesses"
                >
                  ✕
                </button>
              </div>
            )}
            <button onClick={onExportCsv} className="btn-secondary px-3.5 py-1.5 text-[12.5px]">
              Download CSV (15 Cols)
            </button>
            <button onClick={onExportSheets} className="btn-accent px-3.5 py-1.5 text-[12.5px]">
              Google Sheets Ready
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t pt-3">
          <select value={cityFilter} onChange={(e) => setCityFilter(e.target.value)} aria-label="Filter by city" className="rounded-xl border px-2.5 py-1 text-[12px]">
            {cities.map((c) => (
              <option key={c} value={c}>
                {c === "All" ? "City: All" : c}
              </option>
            ))}
          </select>
          <select value={industryFilter} onChange={(e) => setIndustryFilter(e.target.value)} aria-label="Filter by business group" className="rounded-xl border px-2.5 py-1 text-[12px]">
            {industries.map((ind) => (
              <option key={ind} value={ind}>
                {ind === "All" ? "Industry: All" : ind}
              </option>
            ))}
          </select>
          <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} aria-label="Filter by match priority" className="rounded-xl border px-2.5 py-1 text-[12px]">
            <option value="All">Match: All</option>
            <option value="High">Strong match</option>
            <option value="Medium">Moderate match</option>
            <option value="Low">Lower match</option>
          </select>
          <select value={confidenceFilter} onChange={(e) => setConfidenceFilter(e.target.value)} aria-label="Filter by information quality" className="rounded-xl border px-2.5 py-1 text-[12px]">
            <option value="All">Info Quality: All</option>
            <option value="High">Good information</option>
            <option value="Medium">Some details to check</option>
            <option value="Low">Needs checking</option>
          </select>
          <select value={readinessFilter} onChange={(e) => setReadinessFilter(e.target.value)} aria-label="Filter by readiness" className="rounded-xl border px-2.5 py-1 text-[12px]">
            <option value="All">Ready to work with: All</option>
            <option value="READY NOW">Ready to contact</option>
            <option value="HIGH POTENTIAL – NEEDS CONVERSATION">Worth a quick call</option>
            <option value="LONG APPROVAL CYCLE">Takes longer to approve</option>
            <option value="LOW PRIORITY">Lower priority</option>
            <option value="DISQUALIFIED">Not a fit</option>
          </select>
          <select value={contactFilter} onChange={(e) => setContactFilter(e.target.value)} aria-label="Filter by contact status" className="rounded-xl border px-2.5 py-1 text-[12px]">
            <option value="All">Contact: All</option>
            <option value="Verified">Confirmed</option>
            <option value="Partially verified">Partly confirmed</option>
            <option value="Unverified">Contact not yet confirmed</option>
            <option value="Not found">No contact found yet</option>
          </select>
          <select
            value={auditFilter}
            onChange={(e) => setAuditFilter(e.target.value as "All" | "Checked" | "Unchecked")}
            aria-label="Filter by checked status"
            className="rounded-xl border px-2.5 py-1 text-[12px]"
          >
            <option value="All">Team check: All</option>
            <option value="Checked">Checked = Yes</option>
            <option value="Unchecked">Checked = No</option>
          </select>
        </div>
      </div>

      {/* Exact 15-Column Exportable Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[2250px] border-collapse text-left text-[12.5px]">
            <thead className="border-b bg-slate-50">
              <tr>
                {EXACT_15_COLUMNS.map((col, idx) => (
                  <th
                    key={col}
                    className={`whitespace-nowrap px-3.5 py-3 text-left align-bottom ${
                      idx === 0 ? "sticky left-0 z-10 bg-slate-50 border-r" : ""
                    }`}
                  >
                    <span className="tabular-nums text-[10.5px] text-slate-400 mr-1">{idx + 1}.</span>
                    {col}
                  </th>
                ))}
                <th className="whitespace-nowrap px-3.5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filtered.map((lead) => {
                const econ = computeDeploymentEconomics(lead.approxWorkers, settings);
                return (
                  <tr key={lead.id} className={`align-top transition hover:bg-slate-50/70 ${lead.humanDisqualified ? "opacity-60 bg-rose-50/20" : ""}`}>
                    {/* 1. Rank & Compare Checkbox */}
                    <td className="sticky left-0 z-10 border-r bg-surface px-3.5 py-3 tabular-nums font-semibold text-ink">
                      <div className="flex items-center justify-between gap-2">
                        <span>#{lead.rank}</span>
                        <input
                          type="checkbox"
                          checked={compareIds.includes(lead.id)}
                          disabled={!compareIds.includes(lead.id) && compareIds.length >= 5}
                          onChange={() => toggleCompare(lead.id)}
                          aria-label={`Select ${lead.companyName} to compare`}
                          title="Select up to 5 businesses to compare side by side"
                          className="h-3.5 w-3.5 rounded border-slate-300 text-cobalt"
                        />
                      </div>
                      <div className="mt-1 text-[11px] font-normal text-slate-600">Match {lead.totalScore}/100</div>
                      <div className="mt-0.5 text-[10.5px] font-normal text-cobalt">Info {lead.confidenceScore}/100</div>
                      {lead.inPriorityList && <div className="mt-0.5 text-[10.5px] font-medium text-amber-700">★ Priority</div>}
                    </td>

                    {/* 2. Company name + website */}
                    <td className="max-w-[240px] px-3.5 py-3">
                      <button
                        type="button"
                        onClick={() => onInspectLead(lead)}
                        className="text-left font-semibold text-ink hover:text-cobalt hover:underline"
                      >
                        {lead.companyName}
                      </button>
                      {(lead.website || lead.mapsUrl) && (
                        <a
                          href={lead.website || lead.mapsUrl || "#"}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-0.5 block truncate text-[11.5px] text-cobalt hover:underline"
                        >
                          {lead.website || lead.mapsUrl}
                        </a>
                      )}
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        <span className={`pill ${readinessPill(lead.readinessClass)} !text-[10.5px]`}>
                          {formatReadinessLabel(lead.readinessClass)}
                        </span>
                        <span className={`pill ${confidencePill(lead.confidenceLevel)} !text-[10.5px]`}>
                          {formatConfidenceLabel(lead.confidenceLevel)}
                        </span>
                      </div>
                    </td>

                    {/* 3. Type of business */}
                    <td className="max-w-[180px] px-3.5 py-3 text-slate-700">{lead.businessType}</td>

                    {/* 4. City and number of sites */}
                    <td className="max-w-[190px] px-3.5 py-3 text-slate-700">{lead.cityAndSites}</td>

                    {/* 5. Approx. number of hands-on workers */}
                    <td className="max-w-[240px] px-3.5 py-3 text-slate-700">
                      <div>{lead.approxWorkers}</div>
                      <div className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50/70 px-2 py-0.5 tabular-nums text-[10.5px] font-medium text-emerald-800">
                        <span>~{econ.estimatedRecordingHours} hrs (est.)</span>
                        <span>·</span>
                        <span>₹{econ.illustrativeSitePayoutINR.toLocaleString("en-IN")}</span>
                      </div>
                    </td>

                    {/* 6. Hands-on work we could record */}
                    <td className="max-w-[240px] px-3.5 py-3 text-slate-700">{lead.handsOnWork}</td>

                    {/* 7. Why this company */}
                    <td className="max-w-[240px] px-3.5 py-3 text-slate-700">{lead.whyThisCompany}</td>

                    {/* 8. Person to contact */}
                    <td className="max-w-[240px] px-3.5 py-3 text-slate-800 break-words">
                      <div>{lead.personToContact}</div>
                      <span className="mt-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-medium text-slate-600">
                        {formatContactStatusLabel(lead.primaryVerifyStatus)}
                      </span>
                    </td>

                    {/* 9. Backup contact */}
                    <td className="max-w-[220px] px-3.5 py-3 text-slate-600 break-words">{lead.backupContact}</td>

                    {/* 10. Source */}
                    <td className="max-w-[190px] px-3.5 py-3">
                      <a
                        href={lead.source.startsWith("http") ? lead.source.split(" ")[0] : "#"}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block truncate text-[11.5px] text-cobalt hover:underline"
                        title={lead.source}
                      >
                        {lead.source}
                      </a>
                    </td>

                    {/* 11. First channel */}
                    <td className="whitespace-nowrap px-3.5 py-3">
                      <span className="pill pill-brand">{lead.firstChannel}</span>
                    </td>

                    {/* 12. Opening email / DM */}
                    <td className="max-w-[280px] px-3.5 py-3">
                      <div className="line-clamp-4 whitespace-pre-line text-[11.5px] text-slate-700" title={lead.openingOutreach}>
                        {lead.openingOutreach}
                      </div>
                    </td>

                    {/* 13. Priority */}
                    <td className="whitespace-nowrap px-3.5 py-3">
                      <span className={`pill ${priorityPill(lead.priority)}`}>{lead.priority}</span>
                    </td>

                    {/* 14. Checked by you */}
                    <td className="whitespace-nowrap px-3.5 py-3">
                      <button
                        type="button"
                        onClick={() => onToggleChecked(lead, !lead.checkedByYou)}
                        aria-pressed={lead.checkedByYou}
                        className={`rounded-full border px-3 py-1 text-[12px] font-medium transition ${
                          lead.checkedByYou
                            ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                            : "border-slate-300 bg-surface text-slate-600 hover:border-ink hover:text-ink"
                        }`}
                      >
                        {lead.checkedByYou ? "Yes ✓" : "No"}
                      </button>
                    </td>

                    {/* 15. Edited by hand */}
                    <td className="whitespace-nowrap px-3.5 py-3">
                      <InlineEditCell value={lead.editedByHand} onSave={(val) => onSaveEditedByHand(lead, val)} />
                    </td>

                    {/* Actions */}
                    <td className="whitespace-nowrap px-3.5 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button type="button" onClick={() => onInspectLead(lead)} className="btn-secondary px-2.5 py-1 text-[11.5px]">
                          Details
                        </button>
                        <button type="button" onClick={() => onOpenOutreach(lead)} className="btn-tint px-2.5 py-1 text-[11.5px]">
                          Message →
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Collapsible Why We Didn't Select These Businesses */}
      <section className="card overflow-hidden">
        <button
          type="button"
          onClick={() => setShowRejectedDrawer((v) => !v)}
          aria-expanded={showRejectedDrawer}
          className="flex w-full items-center justify-between gap-3 bg-slate-50/70 px-5 py-3.5 text-left transition hover:bg-slate-100/70"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="pill pill-neutral">{rejectedLeads.length} Not Selected</span>
            <span className="text-[14px] font-semibold text-ink">Why We Didn&apos;t Select These Businesses</span>
            <span className="text-[12.5px] text-slate-500">
              Retail-only shops, tiny kiosks, directory pages, or businesses with no verifiable contacts
            </span>
          </div>
          <span className="text-[12px] font-medium text-slate-600">{showRejectedDrawer ? "Hide ▲" : "Show ▼"}</span>
        </button>

        {showRejectedDrawer && (
          <div className="border-t p-4">
            {rejectedLeads.length === 0 ? (
              <p className="text-[13px] text-slate-500">All checked listings qualified for this list.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[12.5px]">
                  <thead className="border-b bg-slate-50">
                    <tr>
                      <th className="px-3 py-2">Business</th>
                      <th className="px-3 py-2">City</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2">Why We Didn&apos;t Select It</th>
                      <th className="px-3 py-2">Where Found</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {rejectedLeads.map((rej) => (
                      <tr key={rej.id} className="hover:bg-slate-50/60">
                        <td className="px-3 py-2.5 font-medium text-ink">{rej.companyName}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">{rej.city}</td>
                        <td className="px-3 py-2.5 text-slate-600">{rej.businessType}</td>
                        <td className="px-3 py-2.5">
                          <span className="pill pill-bad">{rej.rejectionReason}</span>
                        </td>
                        <td className="max-w-[220px] truncate px-3 py-2.5 text-[11.5px] text-slate-500" title={rej.sourceUrl}>
                          <a href={rej.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-cobalt hover:underline">
                            {rej.sourceUrl}
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {showCompareModal && (
        <LeadComparisonModal
          leads={compareLeads}
          settings={settings}
          onClose={() => setShowCompareModal(false)}
          onInspectLead={onInspectLead}
          onOpenOutreach={onOpenOutreach}
        />
      )}
    </div>
  );
}
