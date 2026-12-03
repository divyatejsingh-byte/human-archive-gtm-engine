"use client";

import { useEffect, useMemo } from "react";
import { compareLeadsSideBySide } from "@/lib/ha-intelligence";
import type { AppSettingsRecord, LeadRecord } from "@/lib/ha-types";

const HUMAN_ROW_LABELS: Record<string, string> = {
  fit: "How Good a Match?",
  confidence: "Information Quality",
  readiness: "Ready to Work With?",
  workers: "Estimated Number of Workers",
  tasks: "Type of Work",
  branches: "Locations",
  dm: "Can They Approve?",
  contactQuality: "Contact Details Found",
  approval: "How Fast They Can Approve",
  missing: "Still Needs Checking",
  nextAction: "Suggested Next Step",
};

export default function LeadComparisonModal({
  leads,
  settings,
  onClose,
  onInspectLead,
  onOpenOutreach,
}: {
  leads: LeadRecord[];
  settings: AppSettingsRecord;
  onClose: () => void;
  onInspectLead: (lead: LeadRecord) => void;
  onOpenOutreach: (lead: LeadRecord) => void;
}) {
  const comparison = useMemo(() => compareLeadsSideBySide(leads, settings), [leads, settings]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (comparison.leads.length < 2) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Compare businesses side by side"
        className="flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border bg-surface shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-slate-50 px-6 py-4">
          <div>
            <div className="text-[12px] font-medium text-cobalt">Comparing {comparison.leads.length} of 5 max</div>
            <h2 className="mt-0.5 text-lg font-semibold text-ink">Compare Businesses Side by Side</h2>
          </div>
          <button type="button" onClick={onClose} className="btn-secondary px-3.5 py-1.5 text-[12.5px]">
            Close
          </button>
        </div>

        <div className="flex-1 overflow-auto p-6 space-y-4">
          <div
            className={`rounded-xl border px-4 py-3 text-[13px] ${
              comparison.universalWinnerAllowed
                ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                : "border-amber-200 bg-amber-50/80 text-amber-900"
            }`}
          >
            <b>{comparison.universalWinnerAllowed ? "Best all-round option:" : "Worth knowing before choosing:"}</b>{" "}
            {comparison.universalWinnerAllowed
              ? comparison.universalWinnerNote
              : "No single clear winner yet because these businesses have different strengths or still have unconfirmed details."}
          </div>

          <div className="overflow-x-auto rounded-2xl border">
            <table className="w-full min-w-[780px] border-collapse text-left text-[12.5px]">
              <thead className="border-b bg-slate-50">
                <tr>
                  <th className="w-48 px-4 py-3 font-semibold text-slate-600">What to Compare</th>
                  {comparison.leads.map((l) => (
                    <th key={l.id} className="px-4 py-3 align-top">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onInspectLead(l);
                        }}
                        className="text-left font-semibold text-ink hover:text-cobalt hover:underline"
                      >
                        #{l.rank} {l.companyName}
                      </button>
                      <div className="text-[11px] font-normal text-slate-500">
                        {l.city} · {l.businessType}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {comparison.rows.map((row) => (
                  <tr key={row.key} className="align-top">
                    <td className="bg-slate-50/70 px-4 py-3 font-medium text-ink">{HUMAN_ROW_LABELS[row.key] || row.label}</td>
                    {row.values.map((cell) => {
                      const isStrongest = row.strongestLeadIds.includes(cell.leadId);
                      return (
                        <td key={cell.leadId} className={`px-4 py-3 ${isStrongest ? "bg-emerald-50/60" : ""}`}>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`font-semibold ${isStrongest ? "text-emerald-800" : "text-ink"}`}>{cell.display}</span>
                            {isStrongest && <span className="pill pill-ok !text-[10px]">Best here</span>}
                            {cell.isVerifiedFact === false && <span className="pill pill-warn !text-[10px]">Estimate</span>}
                          </div>
                          {cell.detail && <div className="mt-1 text-[11.5px] text-slate-600">{cell.detail}</div>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                <tr className="bg-slate-50/50">
                  <td className="px-4 py-3 font-medium text-slate-600">Actions</td>
                  {comparison.leads.map((l) => (
                    <td key={l.id} className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onInspectLead(l);
                          }}
                          className="btn-secondary px-2.5 py-1 text-[11.5px]"
                        >
                          Details
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenOutreach(l);
                          }}
                          className="btn-tint px-2.5 py-1 text-[11.5px]"
                        >
                          Message →
                        </button>
                      </div>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
