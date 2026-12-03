"use client";

import { useState } from "react";
import { BRIEF_INDUSTRIES, DEFAULT_CITIES, TARGET_COUNT_OPTIONS } from "@/config/human-archive";
import { getIndustryProfile } from "@/config/industries";
import type { AppSettingsRecord, DiscoveryRunRecord, LeadRecord } from "@/lib/ha-types";
import TagInput from "./TagInput";

export interface PipelineStepProgress {
  index: number;
  key: "discover" | "score" | "enrich" | "draft" | "queue";
  label: string;
  status: "Pending" | "Running" | "Completed" | "Partially Completed" | "Failed";
  detail?: string;
}

export const INITIAL_PIPELINE_STEPS: PipelineStepProgress[] = [
  { index: 1, key: "discover", label: "Looking for businesses", status: "Pending" },
  { index: 2, key: "score", label: "Checking what kind of work they do", status: "Pending" },
  { index: 3, key: "enrich", label: "Finding the right people", status: "Pending" },
  { index: 4, key: "draft", label: "Preparing business information", status: "Pending" },
  { index: 5, key: "queue", label: "Getting your results ready", status: "Pending" },
];

const QUICK_INDIAN_CITIES = ["Delhi NCR", "Hyderabad", "Bengaluru", "Mumbai", "Pune", "Chennai"];

export interface AgentRunParams {
  industry: string;
  subIndustry?: string;
  cities: string[];
  targetCount: number;
  minWorkers: number;
  businessSizePref: "any" | "independent" | "multi_branch" | "large_facility";
  readinessPref: "any" | "ready_now" | "high_potential";
}

function humanProgressLabel(key: PipelineStepProgress["key"]): string {
  switch (key) {
    case "discover":
      return "Looking for businesses";
    case "score":
      return "Checking what kind of work they do";
    case "enrich":
      return "Finding the right people";
    case "draft":
      return "Preparing business information";
    case "queue":
      return "Getting your results ready";
  }
}

function humanStatusLabel(status: PipelineStepProgress["status"]): string {
  switch (status) {
    case "Pending":
      return "Waiting";
    case "Running":
      return "Working...";
    case "Completed":
      return "Done";
    case "Partially Completed":
      return "Done with notes";
    case "Failed":
      return "Needs retry";
  }
}

export default function DiscoveryRunnerStep({
  demo,
  settings,
  runs,
  running,
  steps,
  onRunAgent,
  onRetryStage,
  onOpenPipeline,
  onOpenOutreach,
  onSwitchToDemo,
  onExportCsv,
}: {
  demo: boolean;
  settings: AppSettingsRecord;
  leads?: LeadRecord[];
  runs: DiscoveryRunRecord[];
  running: boolean;
  steps: PipelineStepProgress[];
  onRunAgent: (params: AgentRunParams) => Promise<void>;
  onRetryStage?: (stageKey: "score" | "enrich" | "draft" | "queue", runId?: string) => Promise<void>;
  onOpenPipeline: () => void;
  onOpenOutreach: () => void;
  onSwitchToDemo: () => void;
  onExportCsv: () => void;
}) {
  const [selectedIndustry, setSelectedIndustry] = useState<string>(settings.defaultIndustry || "Repair and Servicing");
  const [customIndustry, setCustomIndustry] = useState<string>("");
  const [subIndustry, setSubIndustry] = useState<string>("");
  const [cities, setCities] = useState<string[]>(
    settings.defaultCities ? settings.defaultCities.split(",").map((s) => s.trim()).filter(Boolean) : DEFAULT_CITIES,
  );
  const [targetCount, setTargetCount] = useState<number>(settings.defaultTargetCount || 50);
  const [minWorkers, setMinWorkers] = useState<number>(settings.minWorkerThreshold || 3);
  const [businessSizePref, setBusinessSizePref] = useState<AgentRunParams["businessSizePref"]>("any");
  const [readinessPref, setReadinessPref] = useState<AgentRunParams["readinessPref"]>("any");
  const [showAdvanced, setShowAdvanced] = useState(false);

  const effectiveIndustry = selectedIndustry === "__custom__" ? customIndustry.trim() : selectedIndustry;
  const profile = getIndustryProfile(effectiveIndustry || "Repair and Servicing");
  const canRun = !running && !!effectiveIndustry && cities.length > 0;

  const addQuickCity = (city: string) => {
    if (!cities.some((c) => c.toLowerCase() === city.toLowerCase())) {
      setCities([...cities, city]);
    }
  };

  const hasStarted = steps.some((s) => s.status !== "Pending") || running;
  const allDone = steps.every((s) => s.status === "Completed" || s.status === "Partially Completed");

  return (
    <div className="page space-y-6">
      <section className="card p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-ink">Start a new search</h2>
            <p className="mt-0.5 max-w-xl text-[13.5px] text-slate-600">
              Pick the type of business and cities below. We search public maps and business listings, check who runs each site, and draft
              plain-language messages for you.
            </p>
          </div>
          {!demo && (
            <button
              type="button"
              onClick={onSwitchToDemo}
              className="btn-secondary px-3.5 py-2 text-[12.5px] text-amber-800 border-amber-200 bg-amber-50 hover:bg-amber-100"
            >
              Try Sample Data First →
            </button>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (canRun) {
              void onRunAgent({
                industry: effectiveIndustry,
                subIndustry: subIndustry.trim() || undefined,
                cities,
                targetCount,
                minWorkers,
                businessSizePref,
                readinessPref,
              });
            }
          }}
          className="mt-6 space-y-5"
        >
          {/* Three Simple Core Questions */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <label className="block text-[13.5px] font-medium text-ink">
                What type of business are you looking for?
                <select
                  value={selectedIndustry}
                  onChange={(e) => {
                    setSelectedIndustry(e.target.value);
                    setSubIndustry("");
                  }}
                  disabled={running}
                  className="mt-1.5 w-full rounded-xl border px-3.5 py-2.5 text-[14px]"
                >
                  {BRIEF_INDUSTRIES.map((ind) => (
                    <option key={ind} value={ind}>
                      {ind}
                    </option>
                  ))}
                  <option value="__custom__">Other type of business (type your own)</option>
                </select>
              </label>
              {selectedIndustry === "__custom__" && (
                <input
                  type="text"
                  value={customIndustry}
                  onChange={(e) => setCustomIndustry(e.target.value)}
                  disabled={running}
                  placeholder="For example: Commercial kitchen servicing"
                  className="mt-2 w-full rounded-xl border px-3.5 py-2 text-[13.5px]"
                  required
                />
              )}
            </div>

            <div className="lg:col-span-5">
              <label className="block text-[13.5px] font-medium text-ink">Which cities should we search?</label>
              <div className="mt-1.5">
                <TagInput
                  value={cities}
                  onChange={setCities}
                  ariaLabel="Cities to search"
                  placeholder="Type a city and press Enter (e.g., Bengaluru)"
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[11.5px] text-slate-400">Suggestions:</span>
                {QUICK_INDIAN_CITIES.map((c) => {
                  const active = cities.some((x) => x.toLowerCase() === c.toLowerCase());
                  return (
                    <button
                      key={c}
                      type="button"
                      disabled={running || active}
                      onClick={() => addQuickCity(c)}
                      className={`rounded-full border px-2 py-0.5 text-[11px] transition ${
                        active
                          ? "border-slate-200 bg-slate-100 text-slate-400"
                          : "border-slate-300 bg-surface text-slate-600 hover:border-accent hover:text-cobalt"
                      }`}
                    >
                      + {c}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-2">
              <label className="block text-[13.5px] font-medium text-ink">
                How many?
                <select
                  value={targetCount}
                  onChange={(e) => setTargetCount(Number(e.target.value))}
                  disabled={running}
                  className="mt-1.5 w-full rounded-xl border px-3 py-2.5 text-[14px]"
                >
                  {TARGET_COUNT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.value === 5 ? "5 (Quick test)" : `${opt.value} businesses`}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {/* Optional Fine-Tuning */}
          <div>
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="text-[13px] font-medium text-slate-600 hover:text-ink"
            >
              {showAdvanced ? "Hide extra options ▲" : "More options (focus area, minimum team size) ▼"}
            </button>

            {showAdvanced && (
              <div className="mt-3 grid grid-cols-1 gap-4 rounded-2xl border bg-slate-50/70 p-4 sm:grid-cols-2 lg:grid-cols-4">
                <label className="block text-[12.5px] font-medium text-ink">
                  Specific type of work (optional)
                  <input
                    list="subindustry-suggestions"
                    type="text"
                    value={subIndustry}
                    onChange={(e) => setSubIndustry(e.target.value)}
                    disabled={running}
                    placeholder={`Any ${profile.label}`}
                    className="mt-1 w-full rounded-xl border px-3 py-2 text-[13px]"
                  />
                  <datalist id="subindustry-suggestions">
                    {profile.subcategories.map((sub) => (
                      <option key={sub} value={sub} />
                    ))}
                  </datalist>
                </label>

                <label className="block text-[12.5px] font-medium text-ink">
                  Minimum workers on site
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={minWorkers}
                    onChange={(e) => setMinWorkers(Math.max(1, Number(e.target.value) || 3))}
                    disabled={running}
                    className="mt-1 w-full rounded-xl border px-3 py-2 text-[13px]"
                  />
                </label>

                <label className="block text-[12.5px] font-medium text-ink">
                  Size preference
                  <select
                    value={businessSizePref}
                    onChange={(e) => setBusinessSizePref(e.target.value as AgentRunParams["businessSizePref"])}
                    disabled={running}
                    className="mt-1 w-full rounded-xl border px-3 py-2 text-[13px]"
                  >
                    <option value="any">Any size</option>
                    <option value="independent">Single workshop / small business</option>
                    <option value="multi_branch">Multi-branch business</option>
                    <option value="large_facility">Large workshop or lab</option>
                  </select>
                </label>

                <label className="block text-[12.5px] font-medium text-ink">
                  Which to show first
                  <select
                    value={readinessPref}
                    onChange={(e) => setReadinessPref(e.target.value as AgentRunParams["readinessPref"])}
                    disabled={running}
                    className="mt-1 w-full rounded-xl border px-3 py-2 text-[13px]"
                  >
                    <option value="any">Best overall match</option>
                    <option value="ready_now">Ready to contact first</option>
                    <option value="high_potential">Worth a call first</option>
                  </select>
                </label>
              </div>
            )}
          </div>

          {/* Healthcare / Sensitive Site Note */}
          {profile.privacyAndComplianceFlags.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-[12.5px] text-amber-900">
              <b className="font-semibold">Important reminder for {profile.label}:</b>{" "}
              {profile.privacyAndComplianceFlags.join(" ")}
            </div>
          )}

          {/* Action Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-5">
            <span className="text-[12.5px] text-slate-500">
              {demo
                ? "Sample Data is active — this runs on pre-checked sample businesses without calling external services."
                : "We only list real businesses found in public search results and never make up names or contacts."}
            </span>
            <button type="submit" disabled={!canRun} className="btn-accent flex items-center gap-2 px-6 py-2.5 text-[14px]">
              {running ? (
                <>
                  <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                  Searching...
                </>
              ) : (
                "Find Businesses"
              )}
            </button>
          </div>
        </form>

        {/* Human-Language Search Progress */}
        {hasStarted && (
          <div className="mt-7 border-t pt-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[13.5px] font-semibold text-ink">Search Progress</h3>
              {allDone && (
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={onOpenPipeline} className="btn-accent px-3.5 py-1.5 text-[12.5px]">
                    Open Businesses →
                  </button>
                  <button type="button" onClick={onOpenOutreach} className="btn-secondary px-3.5 py-1.5 text-[12.5px]">
                    Contact Businesses
                  </button>
                  <button type="button" onClick={onExportCsv} className="btn-secondary px-3.5 py-1.5 text-[12.5px]">
                    Download CSV
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-5">
              {steps.map((st) => {
                const cls =
                  st.status === "Completed"
                    ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                    : st.status === "Partially Completed"
                      ? "border-amber-200 bg-amber-50/70 text-amber-900"
                      : st.status === "Running"
                        ? "border-cobalt bg-tint text-cobalt"
                        : st.status === "Failed"
                          ? "border-rose-200 bg-rose-50 text-rose-800"
                          : "border-slate-200 bg-slate-50/80 text-slate-500";
                const canRetry =
                  !demo &&
                  !running &&
                  onRetryStage &&
                  st.key !== "discover" &&
                  (st.status === "Failed" || st.status === "Partially Completed") &&
                  runs[0]?.id;

                return (
                  <div key={st.index} className={`rounded-xl border p-3.5 transition ${cls}`}>
                    <div className="flex items-center justify-between gap-2 text-[11px] font-medium">
                      <span>{humanStatusLabel(st.status)}</span>
                      {st.status === "Running" && (
                        <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-cobalt/30 border-t-cobalt" />
                      )}
                      {st.status === "Completed" && <span>✓</span>}
                      {st.status === "Partially Completed" && <span>!</span>}
                    </div>
                    <div className="mt-1 text-[13px] font-medium leading-snug">{humanProgressLabel(st.key)}</div>
                    {st.detail && <div className="mt-1 text-[11.5px] opacity-85">{st.detail}</div>}
                    {canRetry && (
                      <button
                        type="button"
                        onClick={() => onRetryStage(st.key as "score" | "enrich" | "draft" | "queue", runs[0]?.id)}
                        className="mt-2 rounded-lg border border-current bg-surface px-2.5 py-1 text-[11.5px] font-medium hover:opacity-80"
                      >
                        Try this step again
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Recent Searches Summary */}
      {runs.length > 0 && (
        <section className="card p-5">
          <h3 className="text-[14px] font-semibold text-ink">Recent Searches</h3>
          <div className="mt-3 divide-y">
            {runs.slice(0, 4).map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-[13px]">
                <div>
                  <span className="font-medium text-ink">{r.industry}</span>
                  <span className="text-slate-500"> · {r.cities}</span>
                  <div className="text-[12px] text-slate-500">
                    Found {r.discoveredCount} · Worth considering {r.qualifiedCount} · Contacts confirmed {r.verifiedCount}
                  </div>
                </div>
                <span className={`pill ${r.status === "completed" ? "pill-ok" : r.status === "failed" ? "pill-bad" : "pill-warn"}`}>
                  {r.status === "completed" ? "Finished" : r.status === "failed" ? "Needs retry" : "Finished with notes"}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
