"use client";

import { useCallback, useEffect, useState } from "react";

interface Vertical { key: string; label: string; industry_context_prompt: string }
interface Metric { id: string; name: string; description: string; weight: number; evaluation_hint: string }
interface Rules {
  target_verticals: Vertical[];
  target_poc_titles: string[];
  qualification_metrics: Metric[];
  disqualifiers: string[];
  pass_threshold: number;
  criteria?: { min_revenue_usd_m: number; min_employees: number; country: string };
}
interface RequalResult { id: string; name: string; before: number | null; after?: number; from: string | null; to?: string; error?: string }

const input = "w-full rounded border px-2 py-1.5 text-sm";

export default function ConfigTab({ onRequalified, setToast }: { onRequalified: () => Promise<void> | void; setToast: (t: { msg: string; err?: boolean }) => void }) {
  const [cfg, setCfg] = useState<Rules | null>(null);
  const [view, setView] = useState<"form" | "json">("form");
  const [jsonText, setJsonText] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [summary, setSummary] = useState<{ threshold: number; total: number; results: RequalResult[] } | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/icp-config", { cache: "no-store" });
    const { config } = await r.json();
    setCfg(config);
    setJsonText(JSON.stringify(config, null, 2));
    setDirty(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!cfg) return <div className="p-6 text-sm text-slate-500">Loading…</div>;

  const update = (patch: Partial<Rules>) => { setCfg({ ...cfg, ...patch }); setDirty(true); setErrors([]); };
  const total = cfg.qualification_metrics.reduce((a, m) => a + (Number(m.weight) || 0), 0);
  const setMetric = (i: number, p: Partial<Metric>) => update({ qualification_metrics: cfg.qualification_metrics.map((m, j) => (j === i ? { ...m, ...p } : m)) });
  const setVertical = (i: number, p: Partial<Vertical>) => update({ target_verticals: cfg.target_verticals.map((v, j) => (j === i ? { ...v, ...p } : v)) });
  const lines = (s: string) => s.split("\n");

  async function save(): Promise<boolean> {
    setBusy("save");
    const r = await fetch("/api/icp-config", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(cfg) });
    const data = await r.json();
    setBusy(null);
    if (!r.ok) { setErrors(data.errors ?? ["Save failed"]); return false; }
    setCfg(data.config); setJsonText(JSON.stringify(data.config, null, 2)); setDirty(false); setErrors([]);
    setToast({ msg: "ICP config saved. Existing leads keep their old scores until you re-run qualification." });
    return true;
  }
  async function reset() {
    if (!window.confirm("Reset the ICP config to the defaults in config/icp-rules.ts? Your edits will be lost.")) return;
    const r = await fetch("/api/icp-config", { method: "DELETE" });
    if (r.ok) { await load(); setToast({ msg: "Reset to the suggested setup" }); }
  }
  async function requalify() {
    if (dirty && !window.confirm("You have unsaved changes. Save them first and then re-score?")) return;
    if (dirty && !(await save())) return;
    setBusy("requal");
    const r = await fetch("/api/companies/requalify", { method: "POST" });
    const data = await r.json();
    setBusy(null);
    if (!r.ok) { setToast({ msg: data.error || "Re-qualification failed", err: true }); return; }
    setSummary(data);
    setToast({ msg: `Re-scored ${data.results.length} scraped leads with the current rules (no re-scraping, no Hunter calls)` });
    await onRequalified();
  }
  function applyJson() {
    try {
      const parsed = JSON.parse(jsonText);
      setCfg(parsed); setDirty(true); setErrors([]);
      setToast({ msg: "JSON loaded into the form. Click Save to validate and apply." });
    } catch (e) {
      setErrors([`Invalid JSON: ${(e as Error).message}`]);
    }
  }

  const changed = summary?.results.filter((r) => r.from !== r.to || r.before !== r.after) ?? [];

  return (
    <div className="min-h-0 flex-1 overflow-auto p-4">
      <div className="mx-auto max-w-4xl space-y-4">
        <div>
          <h2 className="text-3xl">Who We Target</h2>
          <p className="mt-1 text-[15px] text-slate-600">Tell the tool which companies count as a good fit. Change a rule, save, then click &quot;Re-score all companies&quot; to apply it to the ones already found.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-md border bg-white shadow-xs p-0.5 text-sm">
            {(["form", "json"] as const).map((v) => (
              <button key={v} onClick={() => { if (v === "json") setJsonText(JSON.stringify(cfg, null, 2)); setView(v); }} className={`rounded px-3 py-1 ${view === v ? "bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200" : "text-slate-600"}`}>{v === "form" ? "Form" : "JSON editor"}</button>
            ))}
          </div>
          {dirty && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">unsaved changes</span>}
          <div className="ml-auto flex flex-wrap gap-2">
            <button onClick={reset} className="rounded-md border px-3 py-1.5 text-sm hover:bg-slate-50">Reset to the suggested setup</button>
            <button onClick={save} disabled={!!busy || !dirty} className="rounded-md bg-ink px-3 py-1.5 text-sm text-white hover:bg-slate-700 disabled:opacity-40">{busy === "save" ? "Saving…" : "Save config"}</button>
            <button onClick={requalify} disabled={!!busy} className="rounded-md bg-ink px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-40">{busy === "requal" ? "Re-scoring…" : "Re-score all companies"}</button>
          </div>
        </div>

        {errors.length > 0 && (
          <ul className="list-disc rounded-lg border border-rose-200 bg-rose-50 p-3 pl-7 text-sm text-rose-800">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
        )}

        {summary && (
          <div className="rounded-2xl border bg-white shadow-xs p-3 text-sm">
            <div className="font-medium">Last re-qualification: {summary.total} leads scored at threshold {summary.threshold}; {changed.length} changed</div>
            <ul className="mt-1 space-y-0.5 text-xs text-slate-600">
              {summary.results.map((r) => (
                <li key={r.id}>{r.name}: {r.error ? <span className="text-rose-600">{r.error}</span> : <>{r.before ?? "–"} → <b>{r.after}</b> ({r.from ?? "new"} → <b>{r.to}</b>)</>}</li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-slate-500">Leads that dropped below the threshold keep any existing contacts/drafts for your review; no new Hunter credits are spent here. Leads that newly pass are enriched on the next pipeline/batch run.</p>
          </div>
        )}

        {view === "json" ? (
          <div className="space-y-2 rounded-2xl border bg-white shadow-xs p-3">
            <textarea value={jsonText} onChange={(e) => setJsonText(e.target.value)} spellCheck={false} rows={30} className="w-full rounded border p-2 font-mono text-xs" />
            <button onClick={applyJson} className="rounded-md border px-3 py-1.5 text-sm hover:bg-slate-50">Load JSON into form</button>
            <span className="ml-2 text-xs text-slate-500">Then click Save config to validate (weights must total 100) and apply.</span>
          </div>
        ) : (
          <>
            <section className="rounded-2xl border bg-white shadow-xs p-4">
              <h3 className="mb-3 text-sm font-semibold">How we decide who fits</h3>
              <div className="flex flex-wrap gap-6">
                <label className="text-sm">Minimum fit score to qualify (0 to 100)
                  <input type="number" min={0} max={100} value={cfg.pass_threshold} onChange={(e) => update({ pass_threshold: Number(e.target.value) })} className={`${input} mt-1 w-28`} />
                </label>
                <p className="max-w-md self-end text-xs text-slate-500">Leads at or above this score (and with no disqualifier) are shortlisted. Hunter.io is only called for shortlisted leads at or above it.</p>
              </div>
              <div className="mt-4 rounded-xl border bg-slate-50 p-3">
                <div className="eyebrow mb-2">Size and country rules</div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="text-xs font-medium text-slate-600">Revenue above ($M)
                    <input type="number" min={0} value={cfg.criteria?.min_revenue_usd_m ?? 20} onChange={(e) => update({ criteria: { min_employees: 50, country: "US", ...cfg.criteria, min_revenue_usd_m: Number(e.target.value) } })} className={`${input} mt-1`} />
                  </label>
                  <label className="text-xs font-medium text-slate-600">Employees at least
                    <input type="number" min={0} value={cfg.criteria?.min_employees ?? 50} onChange={(e) => update({ criteria: { min_revenue_usd_m: 20, country: "US", ...cfg.criteria, min_employees: Number(e.target.value) } })} className={`${input} mt-1`} />
                  </label>
                  <label className="text-xs font-medium text-slate-600">Based in
                    <input type="text" value={cfg.criteria?.country ?? "US"} onChange={(e) => update({ criteria: { min_revenue_usd_m: 20, min_employees: 50, ...cfg.criteria, country: e.target.value } })} className={`${input} mt-1`} />
                  </label>
                </div>
                <p className="mt-2 text-xs text-slate-500">These numbers are what scoring checks, and what every industry search starts from (you can still change them per industry).</p>
              </div>
              <label className="mt-4 block text-sm">Automatic rejections <span className="text-xs text-slate-500">(one per line; any match rejects the lead regardless of score)</span>
                <textarea value={cfg.disqualifiers.join("\n")} onChange={(e) => update({ disqualifiers: lines(e.target.value) })} rows={4} className={`${input} mt-1`} />
              </label>
            </section>

            <section className="rounded-2xl border bg-white shadow-xs p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold">What we score (the points add up to 100)</h3>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${total === 100 ? "bg-emerald-50 text-emerald-600 border border-emerald-200" : "bg-rose-50 text-rose-600 border border-rose-200"}`}>Total weight {total}/100</span>
              </div>
              <div className="space-y-3">
                {cfg.qualification_metrics.map((m, i) => (
                  <div key={i} className="space-y-2 rounded border bg-slate-50 p-3">
                    <div className="grid gap-2 sm:grid-cols-[140px_1fr_90px_auto]">
                      <input value={m.id} onChange={(e) => setMetric(i, { id: e.target.value })} placeholder="id (snake_case)" className={input} />
                      <input value={m.name} onChange={(e) => setMetric(i, { name: e.target.value })} placeholder="Name" className={input} />
                      <input type="number" min={0} max={100} value={m.weight} onChange={(e) => setMetric(i, { weight: Number(e.target.value) })} className={input} title="Weight (points)" />
                      <button onClick={() => update({ qualification_metrics: cfg.qualification_metrics.filter((_, j) => j !== i) })} className="rounded border border-rose-300 px-2 text-sm text-rose-700 hover:bg-rose-50">Remove</button>
                    </div>
                    <input value={m.description} onChange={(e) => setMetric(i, { description: e.target.value })} placeholder="Description" className={input} />
                    <textarea value={m.evaluation_hint} onChange={(e) => setMetric(i, { evaluation_hint: e.target.value })} placeholder="Evaluation hint: how the model should award points" rows={2} className={input} />
                  </div>
                ))}
              </div>
              <button onClick={() => update({ qualification_metrics: [...cfg.qualification_metrics, { id: "", name: "", description: "", weight: 0, evaluation_hint: "" }] })} className="mt-3 rounded-md border px-3 py-1.5 text-sm hover:bg-slate-50">+ Add metric</button>
              <p className="mt-2 text-xs text-slate-500">Without a Gemini key only the default metric ids (scale, small_team, fragmentation, trigger) can be scored; custom metrics score 0 in mock mode.</p>
            </section>

            <section className="rounded-2xl border bg-white shadow-xs p-4">
              <h3 className="mb-1 text-sm font-semibold">Who we contact (job titles)</h3>
              <p className="mb-2 text-xs text-slate-500">One per line, in priority order. Passed to Hunter Domain Search and used to rank decision-makers.</p>
              <textarea value={cfg.target_poc_titles.join("\n")} onChange={(e) => update({ target_poc_titles: lines(e.target.value) })} rows={6} className={input} />
            </section>

            <section className="rounded-2xl border bg-white shadow-xs p-4">
              <h3 className="mb-1 text-sm font-semibold">Industries we target</h3>
              <p className="mb-3 text-xs text-slate-500">The industry context prompt is what Gemini uses to angle the cold email for that vertical. The <code>other</code> bucket is always kept.</p>
              <div className="space-y-3">
                {cfg.target_verticals.map((v, i) => (
                  <div key={i} className="space-y-2 rounded border bg-slate-50 p-3">
                    <div className="grid gap-2 sm:grid-cols-[200px_1fr_auto]">
                      <input value={v.key} onChange={(e) => setVertical(i, { key: e.target.value })} placeholder="key (snake_case)" className={input} />
                      <input value={v.label} onChange={(e) => setVertical(i, { label: e.target.value })} placeholder="Label" className={input} />
                      <button onClick={() => update({ target_verticals: cfg.target_verticals.filter((_, j) => j !== i) })} disabled={v.key === "other"} className="rounded border border-rose-300 px-2 text-sm text-rose-700 hover:bg-rose-50 disabled:opacity-30">Remove</button>
                    </div>
                    <textarea value={v.industry_context_prompt} onChange={(e) => setVertical(i, { industry_context_prompt: e.target.value })} rows={3} placeholder="Industry context prompt" className={input} />
                  </div>
                ))}
              </div>
              <button onClick={() => update({ target_verticals: [...cfg.target_verticals, { key: "", label: "", industry_context_prompt: "" }] })} className="mt-3 rounded-md border px-3 py-1.5 text-sm hover:bg-slate-50">+ Add vertical</button>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
