"use client";

import { useState } from "react";
import type { DiscoveryRunRecord } from "@/lib/ha-types";

function friendlyRunStatus(status: string) {
  if (status === "completed") return { cls: "pill-ok", text: "Finished" };
  if (status === "failed") return { cls: "pill-bad", text: "Needs retry" };
  if (status === "partial") return { cls: "pill-warn", text: "Finished with notes" };
  return { cls: "pill-neutral", text: "In progress" };
}

export default function RunHistoryStep({
  demo,
  runs,
  onReopenRun,
  onRetryRunStage,
  onExportRunCsv,
  onGoRunner,
}: {
  demo: boolean;
  runs: DiscoveryRunRecord[];
  onReopenRun: (runId: string) => Promise<void> | void;
  onRetryRunStage?: (runId: string, stage: "score" | "enrich" | "draft" | "queue") => Promise<void> | void;
  onExportRunCsv: (runId: string) => void;
  onGoRunner: () => void;
}) {
  const [compareA, setCompareA] = useState<string>(runs[0]?.id ?? "");
  const [compareB, setCompareB] = useState<string>(runs[1]?.id ?? "");

  const runA = runs.find((r) => r.id === compareA) ?? runs[0];
  const runB = runs.find((r) => r.id === compareB) ?? runs[1];

  if (runs.length === 0) {
    return (
      <div className="page">
        <div className="card p-12 text-center">
          <h2 className="text-lg font-semibold text-ink">No previous searches yet</h2>
          <p className="mx-auto mt-1.5 max-w-md text-[13.5px] text-slate-600">
            Every search you run is saved here so you can reopen results, retry unfinished steps, or download the spreadsheet later.
          </p>
          <button onClick={onGoRunner} className="btn-accent mt-5 px-5 py-2 text-[13.5px]">
            Find Businesses
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page space-y-6">
      <section className="card overflow-hidden">
        <div className="border-b bg-slate-50/80 px-5 py-3.5">
          <h2 className="text-[14px] font-semibold text-ink">Saved Searches ({runs.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead className="border-b bg-slate-50">
              <tr>
                <th className="px-4 py-3">What You Searched</th>
                <th className="px-4 py-3">When</th>
                <th className="px-4 py-3">Results</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {runs.map((r) => {
                const stBadge = friendlyRunStatus(r.status);
                const retryableStage = (["score", "enrich", "draft", "queue"] as const).find(
                  (sk) =>
                    r.stageStatuses?.[sk]?.status === "Failed" ||
                    r.stageStatuses?.[sk]?.status === "Partially Completed" ||
                    r.stageStatuses?.[sk]?.status === "Pending",
                );
                return (
                  <tr key={r.id} className="align-top hover:bg-slate-50/70">
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-ink">
                        {r.industry} {r.subIndustry ? `(${r.subIndustry})` : ""}
                      </div>
                      <div className="text-[12px] text-slate-500">
                        {r.cities} · Looking for {r.targetCount} · Min {r.minWorkers} workers
                      </div>
                      {r.retryLog?.length > 0 && (
                        <div className="mt-1 text-[11.5px] text-cobalt">
                          Retried {r.retryLog.length} time{r.retryLog.length > 1 ? "s" : ""} cleanly
                        </div>
                      )}
                      {r.error && <div className="mt-1 text-[11.5px] text-amber-800">{r.error}</div>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 tabular-nums text-[12px] text-slate-600">
                      <div>{new Date(r.createdAt).toLocaleDateString()}</div>
                      <div className="text-slate-400">{new Date(r.createdAt).toLocaleTimeString()}</div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 tabular-nums text-[12.5px] text-slate-700">
                      <div>
                        <b>{r.discoveredCount}</b> found · <b>{r.qualifiedCount}</b> good match
                      </div>
                      <div className="text-[11.5px] text-slate-500">
                        {r.verifiedCount} contacts confirmed · {r.duplicatesRemoved} duplicates removed
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <span className={`pill ${stBadge.cls}`}>{stBadge.text}</span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button onClick={() => onReopenRun(r.id)} className="btn-secondary px-3 py-1.5 text-[12px]">
                          Open Results
                        </button>
                        {!demo && onRetryRunStage && retryableStage && (
                          <button
                            onClick={() => void onRetryRunStage(r.id, retryableStage)}
                            className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-[12px] font-medium text-amber-900 hover:bg-amber-100"
                          >
                            Try Again
                          </button>
                        )}
                        <button onClick={() => onExportRunCsv(r.id)} className="btn-tint px-3 py-1.5 text-[12px]">
                          Download CSV
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {runs.length >= 2 && runA && runB && (
        <section className="card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-[15px] font-semibold text-ink">Compare Two Searches</h3>
              <p className="text-[12.5px] text-slate-500">See which city or industry gave stronger businesses.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <select value={runA.id} onChange={(e) => setCompareA(e.target.value)} className="rounded-xl border px-3 py-1.5 text-[12.5px]">
                {runs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.industry} ({new Date(r.createdAt).toLocaleDateString()})
                  </option>
                ))}
              </select>
              <select value={runB.id} onChange={(e) => setCompareB(e.target.value)} className="rounded-xl border px-3 py-1.5 text-[12.5px]">
                {runs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.industry} ({new Date(r.createdAt).toLocaleDateString()})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 tabular-nums">
            {[runA, runB].map((run, idx) => (
              <div key={`${run.id}-${idx}`} className="rounded-xl border bg-slate-50/70 p-4 text-[13px] space-y-1.5">
                <div className="text-[12px] font-medium text-cobalt">{run.industry}</div>
                <div className="font-semibold text-ink">{run.cities}</div>
                <div>Businesses found: <b>{run.discoveredCount}</b> ({run.duplicatesRemoved} duplicates removed)</div>
                <div>Good match: <b>{run.qualifiedCount}</b> · Not selected: <b>{run.rejectedCount}</b></div>
                <div>Contacts confirmed: <b>{run.verifiedCount}</b></div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
