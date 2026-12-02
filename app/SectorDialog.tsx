"use client";

import { useState } from "react";
import { useEscape } from "./useEscape";

export interface Criteria { min_revenue_usd_m: number; min_employees: number; country: string }
export type DialogMode = "start" | "more" | "edit";

const SIZES = [10, 15, 25, 40];

/** Start, extend or edit an industry search. Nothing runs until a button here is clicked. */
export default function SectorDialog({ mode, label, nicheKey, baseline, current, serper, maxPerSearch, onClose, onDone, setToast }: {
  mode: DialogMode;
  label: string;
  nicheKey: string;
  baseline: Criteria; // the current ICP's numeric rules
  current?: Criteria; // rules this industry was last searched with (edit / more)
  serper: boolean;
  maxPerSearch: number;
  onClose: () => void;
  onDone: () => void;
  setToast: (t: { msg: string; err?: boolean }) => void;
}) {
  useEscape(true, onClose);
  const start = current ?? baseline;
  const same = (a: Criteria, b: Criteria) => a.min_revenue_usd_m === b.min_revenue_usd_m && a.min_employees === b.min_employees && a.country === b.country;
  const [keepIcp, setKeepIcp] = useState(mode === "edit" ? false : same(start, baseline));
  const [c, setC] = useState<Criteria>(start);
  const [limit, setLimit] = useState(15);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const rules = keepIcp ? baseline : c;
  const searches = 3 + limit * 3;
  const money = (m: number) => (m >= 1000 ? `$${m / 1000}B` : `$${m}M`);

  async function submit() {
    setBusy(true); setErr(null);
    const criteria = keepIcp ? baseline : { ...c, country: c.country.trim() || "US" };
    const r = await fetch("/api/sectors", {
      method: mode === "edit" ? "PATCH" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(mode === "edit" ? { nicheKey, criteria } : { nicheKey, criteria, limit, more: mode === "more" }),
    });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setErr(d.error ?? `Failed (${r.status})`); return; }
    if (mode === "edit") {
      const n = (d.rescored ?? []).length;
      const changed = (d.rescored ?? []).filter((x: { from: string | null; to?: string }) => x.from !== x.to).length;
      setToast({ msg: `Saved. Re-scored ${n} companies (${changed} changed). No new searches were run.` });
    } else setToast({ msg: `Searching ${label} in the background. Results appear on this page as they come in.` });
    onDone();
  }

  const title = mode === "start" ? `Find companies in ${label}` : mode === "more" ? `Search for more in ${label}` : `Edit the ICP for ${label}`;
  const field = "w-full rounded-lg border px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-500";

  return (
    <div role="dialog" aria-modal="true" aria-label="Industry search" className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-slate-900/50 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="my-8 w-full max-w-xl rounded-3xl bg-white shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b px-6 py-4">
          <div>
            <div className="eyebrow">Industry search</div>
            <h2 className="mt-1 text-2xl leading-tight">{title}</h2>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-ink" aria-label="Close">✕</button>
        </div>

        <div className="space-y-5 px-6 py-5">
          <p className="text-[15px] leading-relaxed text-slate-600">
            {mode === "edit"
              ? "Saving re-scores the companies already on this page using the new rules. It does not search the web again, so it costs no credits."
              : "We search the web for companies in this industry, check each one against the ICP below, and keep the results on a page for this industry. Companies you already have are skipped, so no credit is spent on them twice."}
          </p>

          <div>
            <div className="eyebrow mb-2">The ICP for this search</div>
            <div className="rounded-2xl border bg-slate-50 p-4">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="pill pill-brand">Industry: {label}</span>
                <span className="text-xs text-meta">the only thing that changes from your ICP</span>
              </div>

              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {mode !== "edit" && (
                  <button onClick={() => setKeepIcp(true)} className={`rounded-xl border p-3 text-left text-sm ${keepIcp ? "border-ink bg-white ring-1 ring-ink" : "bg-white hover:border-slate-400"}`}>
                    <div className="font-medium text-ink">{keepIcp ? "● " : "○ "}Keep my ICP</div>
                    <div className="mt-0.5 text-xs text-slate-600">Same rules, only the industry changes.</div>
                  </button>
                )}
                <button onClick={() => setKeepIcp(false)} className={`rounded-xl border p-3 text-left text-sm ${!keepIcp ? "border-ink bg-white ring-1 ring-ink" : "bg-white hover:border-slate-400"} ${mode === "edit" ? "sm:col-span-2" : ""}`}>
                  <div className="font-medium text-ink">{!keepIcp ? "● " : "○ "}Edit the ICP</div>
                  <div className="mt-0.5 text-xs text-slate-600">Change the size and country rules for this industry only.</div>
                </button>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <label className="text-xs font-medium text-slate-600">Revenue above ($M)
                  <input type="number" min={0} disabled={keepIcp} value={rules.min_revenue_usd_m} onChange={(e) => setC({ ...c, min_revenue_usd_m: Number(e.target.value) })} className={`${field} mt-1`} />
                </label>
                <label className="text-xs font-medium text-slate-600">Employees at least
                  <input type="number" min={0} disabled={keepIcp} value={rules.min_employees} onChange={(e) => setC({ ...c, min_employees: Number(e.target.value) })} className={`${field} mt-1`} />
                </label>
                <label className="text-xs font-medium text-slate-600">Based in
                  <input type="text" disabled={keepIcp} value={rules.country} onChange={(e) => setC({ ...c, country: e.target.value })} className={`${field} mt-1`} placeholder="US" />
                </label>
              </div>
              <p className="mt-3 text-xs text-slate-600">
                In plain words: a good fit is a {label} company based in {rules.country === "US" ? "the USA" : rules.country} with at least {rules.min_employees} employees and over {money(rules.min_revenue_usd_m)} in revenue. A data warehouse is pointed out, never required.
              </p>
            </div>
          </div>

          {mode !== "edit" && (
            <div>
              <label className="eyebrow mb-2 block">How many new companies to look at</label>
              <div className="flex flex-wrap gap-2">
                {SIZES.filter((n) => n <= maxPerSearch).map((n) => (
                  <button key={n} onClick={() => setLimit(n)} className={`rounded-full border px-4 py-1.5 text-sm font-medium ${limit === n ? "border-ink bg-ink text-white" : "hover:bg-slate-100"}`}>{n}</button>
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-600">Uses about <b className="text-ink">{searches} web searches</b>. It runs only when you press Start, and a company is never searched twice.</p>
            </div>
          )}

          {!serper && mode !== "edit" && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-700">Finding companies needs a Serper key (SERPER_API_KEY in .env), which isn&apos;t set.</p>}
          {err && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{err}</p>}
        </div>

        <div className="flex justify-end gap-2 border-t px-6 py-4">
          <button onClick={onClose} className="btn-secondary px-5 py-2.5 text-sm">Cancel</button>
          <button onClick={submit} disabled={busy || (mode !== "edit" && !serper)} className="btn-primary px-6 py-2.5 text-sm">
            {busy ? "Working…" : mode === "edit" ? "Save & re-score" : "Start search"}
          </button>
        </div>
      </div>
    </div>
  );
}
