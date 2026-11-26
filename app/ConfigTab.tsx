"use client";

import { useCallback, useEffect, useState } from "react";
import TagInput from "./TagInput";
import type { IcpCriteria } from "../config/icp-rules";

interface Vertical { key: string; label: string; industry_context_prompt: string }
interface Metric { id: string; name: string; description: string; weight: number; evaluation_hint: string }
interface Rules {
  target_verticals: Vertical[];
  target_poc_titles: string[];
  qualification_metrics: Metric[];
  disqualifiers: string[];
  pass_threshold: number;
  criteria: IcpCriteria;
}
interface RequalResult { id: string; name: string; before: number | null; after?: number; from: string | null; to?: string; error?: string }

const input = "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-500";
const card = "rounded-2xl border bg-white p-4 shadow-xs";
const snake = (label: string, taken: Set<string>) => {
  let k = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  if (!/^[a-z]/.test(k)) k = `x_${k}`;
  let out = k || "industry";
  for (let i = 2; taken.has(out); i++) out = `${k}_${i}`;
  return out;
};

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm text-slate-700">
      <span className="font-medium">{label}</span>
      <div className="mt-1">{children}</div>
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export default function ConfigTab({ onRequalified, onSaved, setToast }: { onRequalified: () => Promise<void> | void; onSaved: () => Promise<void> | void; setToast: (t: { msg: string; err?: boolean }) => void }) {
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

  const c = cfg.criteria;
  const update = (patch: Partial<Rules>) => { setCfg({ ...cfg, ...patch }); setDirty(true); setErrors([]); };
  const setCrit = (patch: Partial<IcpCriteria>) => update({ criteria: { ...c, ...patch } });
  const num = (v: string) => (v === "" ? 0 : Math.max(0, Number(v) || 0));
  const total = cfg.qualification_metrics.reduce((a, m) => a + (Number(m.weight) || 0), 0);
  const setMetric = (i: number, p: Partial<Metric>) => update({ qualification_metrics: cfg.qualification_metrics.map((m, j) => (j === i ? { ...m, ...p } : m)) });
  const setVertical = (i: number, p: Partial<Vertical>) => update({ target_verticals: cfg.target_verticals.map((v, j) => (j === i ? { ...v, ...p } : v)) });
  const lines = (s: string) => s.split("\n");

  const industryLabels = cfg.target_verticals.filter((v) => v.key !== "other").map((v) => v.label);
  function setIndustries(labels: string[]) {
    const keep = cfg!.target_verticals.filter((v) => v.key === "other" || labels.some((l) => l.toLowerCase() === v.label.toLowerCase()));
    const taken = new Set(keep.map((v) => v.key));
    const added = labels
      .filter((l) => !keep.some((v) => v.label.toLowerCase() === l.toLowerCase()))
      .map((label) => {
        const key = snake(label, taken);
        taken.add(key);
        return { key, label, industry_context_prompt: `${label} firms: lifecycle outreach built on the client data they already have, with zero migration. Edit this angle under "Industry email angles".` };
      });
    const other = keep.filter((v) => v.key === "other");
    update({ target_verticals: [...keep.filter((v) => v.key !== "other"), ...added, ...other] });
  }

  async function save(): Promise<boolean> {
    setBusy("save");
    const r = await fetch("/api/icp-config", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(cfg) });
    const data = await r.json();
    setBusy(null);
    if (!r.ok) { setErrors(data.errors ?? ["Save failed"]); return false; }
    setCfg(data.config); setJsonText(JSON.stringify(data.config, null, 2)); setDirty(false); setErrors([]);
    setToast({ msg: "ICP saved. New searches, scans and contact lookups use it now. Re-run qualification to re-score leads you already have." });
    await onSaved();
    return true;
  }
  async function reset() {
    if (!window.confirm("Reset everything on this page to the Sortment default ICP? Your edits will be lost.")) return;
    const r = await fetch("/api/icp-config", { method: "DELETE" });
    if (r.ok) { await load(); await onSaved(); setToast({ msg: "Reset to the Sortment default ICP" }); }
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
    setToast({ msg: `Re-scored ${data.results.length} scraped leads with the saved ICP (no re-scraping, no Hunter calls)` });
    await onRequalified();
  }
  function applyJson() {
    try {
      setCfg(JSON.parse(jsonText)); setDirty(true); setErrors([]);
      setToast({ msg: "JSON loaded into the form. Click Save ICP Config to validate and apply." });
    } catch (e) {
      setErrors([`Invalid JSON: ${(e as Error).message}`]);
    }
  }

  const changed = summary?.results.filter((r) => r.from !== r.to || r.before !== r.after) ?? [];

  return (
    <div className="min-h-0 flex-1 overflow-auto p-4">
      <div className="mx-auto max-w-4xl space-y-4">
        <div>
          <h2 className="text-3xl">ICP &amp; Matrix Config</h2>
          <p className="mt-1 text-[15px] text-slate-600">Everything that decides who we look for, who we skip and how they score lives here. Save, and the next search, scan, score and contact lookup uses it. Nothing about it is fixed in the code.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-md border bg-white p-0.5 text-sm shadow-xs">
            {(["form", "json"] as const).map((v) => (
              <button key={v} onClick={() => { if (v === "json") setJsonText(JSON.stringify(cfg, null, 2)); setView(v); }} className={`rounded px-3 py-1 ${view === v ? "bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200" : "text-slate-600"}`}>{v === "form" ? "Form" : "JSON editor"}</button>
            ))}
          </div>
          {dirty && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">unsaved changes</span>}
          <div className="ml-auto flex flex-wrap gap-2">
            <button onClick={reset} className="btn-secondary px-3 py-1.5 text-sm">Reset to Sortment Default ICP</button>
            <button onClick={requalify} disabled={!!busy} className="btn-secondary px-3 py-1.5 text-sm disabled:opacity-40">{busy === "requal" ? "Re-scoring…" : "Re-run qualification on all scraped leads"}</button>
            <button onClick={save} disabled={!!busy || !dirty} className="btn-primary px-4 py-1.5 text-sm disabled:opacity-40">{busy === "save" ? "Saving…" : "Save ICP Config"}</button>
          </div>
        </div>

        {errors.length > 0 && <ul className="list-disc rounded-lg border border-rose-200 bg-rose-50 p-3 pl-7 text-sm text-rose-800">{errors.map((e) => <li key={e}>{e}</li>)}</ul>}

        {summary && (
          <div className={card + " text-sm"}>
            <div className="font-medium">Last re-qualification: {summary.total} leads scored at threshold {summary.threshold}; {changed.length} changed</div>
            <ul className="mt-1 space-y-0.5 text-xs text-slate-600">
              {summary.results.map((r) => (
                <li key={r.id}>{r.name}: {r.error ? <span className="text-rose-600">{r.error}</span> : <>{r.before ?? "–"} → <b>{r.after}</b> ({r.from ?? "new"} → <b>{r.to}</b>)</>}</li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-slate-500">Leads that dropped below the threshold keep any existing contacts and drafts for your review; no new Hunter credits are spent here. Leads that newly pass are enriched on the next scan.</p>
          </div>
        )}

        {view === "json" ? (
          <div className={card + " space-y-2"}>
            <textarea value={jsonText} onChange={(e) => setJsonText(e.target.value)} spellCheck={false} rows={32} className="w-full rounded border p-2 font-mono text-xs" />
            <button onClick={applyJson} className="btn-secondary px-3 py-1.5 text-sm">Load JSON into form</button>
            <span className="ml-2 text-xs text-slate-500">Then click Save ICP Config to validate (scoring weights must total 100) and apply.</span>
          </div>
        ) : (
          <>
            <section className={card}>
              <h3 className="mb-3 text-sm font-semibold">Firmographics &amp; bounds</h3>
              <Field label="Target geographies" hint="Headquarters countries that fit, for example US. Used to search, to score and to reject. The first one is the main one.">
                <TagInput value={c.target_geographies} onChange={(v) => setCrit({ target_geographies: v, country: v[0] ?? c.country })} placeholder="US" ariaLabel="Target geographies" />
              </Field>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <Field label="Minimum headcount"><input type="number" min={0} value={c.min_employees} onChange={(e) => setCrit({ min_employees: num(e.target.value) })} className={input} /></Field>
                <Field label="Maximum headcount" hint="0 = no upper limit"><input type="number" min={0} value={c.max_employees} onChange={(e) => setCrit({ max_employees: num(e.target.value) })} className={input} /></Field>
                <Field label="Minimum locations" hint="Offices for full multi-location points"><input type="number" min={0} value={c.min_locations} onChange={(e) => setCrit({ min_locations: num(e.target.value) })} className={input} /></Field>
                <Field label="Minimum revenue ($M)" hint="Revenue must be above this"><input type="number" min={0} value={c.min_revenue_usd_m} onChange={(e) => setCrit({ min_revenue_usd_m: num(e.target.value) })} className={input} /></Field>
                <Field label="Maximum revenue ($M)" hint="0 = no upper limit"><input type="number" min={0} value={c.max_revenue_usd_m} onChange={(e) => setCrit({ max_revenue_usd_m: num(e.target.value) })} className={input} /></Field>
              </div>
            </section>

            <section className={card}>
              <h3 className="mb-3 text-sm font-semibold">Target industries &amp; search keywords</h3>
              <Field label="Target industries" hint="Add or remove an industry. Each one is searched for and scored as a fit.">
                <TagInput value={industryLabels} onChange={setIndustries} placeholder="Accounting" ariaLabel="Target industries" />
              </Field>
              <div className="mt-4">
                <Field label="Discovery keywords" hint="Steer Hunter Discover, Google (Serper) and Gemini when you click Find 10 new companies.">
                  <TagInput value={c.discovery_keywords} onChange={(v) => setCrit({ discovery_keywords: v })} placeholder="tax" ariaLabel="Discovery keywords" />
                </Field>
              </div>
              <details className="mt-4">
                <summary className="cursor-pointer text-xs font-medium text-indigo-600">Industry email angles (what the drafted email says for each industry)</summary>
                <div className="mt-2 space-y-3">
                  {cfg.target_verticals.map((v, i) => (
                    <div key={i} className="space-y-2 rounded-xl border bg-slate-50 p-3">
                      <div className="grid gap-2 sm:grid-cols-[200px_1fr]">
                        <input value={v.key} disabled title="Internal key" className={input + " bg-slate-100 text-slate-500"} readOnly />
                        <input value={v.label} onChange={(e) => setVertical(i, { label: e.target.value })} placeholder="Label" className={input} />
                      </div>
                      <textarea value={v.industry_context_prompt} onChange={(e) => setVertical(i, { industry_context_prompt: e.target.value })} rows={3} className={input} />
                    </div>
                  ))}
                </div>
              </details>
            </section>

            <section className={card}>
              <h3 className="mb-3 text-sm font-semibold">Exclusion rules</h3>
              <Field label="Excluded domains" hint="Never scanned and never a fit: mega-firms and associations. A brand's other country sites (kpmg.ca) are skipped too.">
                <TagInput value={c.excluded_domains} onChange={(v) => setCrit({ excluded_domains: v })} placeholder="kpmg.com" ariaLabel="Excluded domains" />
              </Field>
              <div className="mt-4">
                <Field label="Excluded keywords" hint="A company whose name or website address contains one of these words is skipped.">
                  <TagInput value={c.excluded_keywords} onChange={(v) => setCrit({ excluded_keywords: v })} placeholder="government" ariaLabel="Excluded keywords" />
                </Field>
              </div>
            </section>

            <section className={card}>
              <h3 className="mb-3 text-sm font-semibold">Tech stack &amp; lean marketing signals</h3>
              <Field label="Legacy tools watched" hint="Tools that signal scattered client data. The scraper and the extractor look for these by name.">
                <TagInput value={c.legacy_tools_watched} onChange={(v) => setCrit({ legacy_tools_watched: v })} placeholder="Karbon" ariaLabel="Legacy tools watched" />
              </Field>
              <div className="mt-4 max-w-xs">
                <Field label="Maximum marketing team size" hint="A team this small or smaller counts as lean marketing"><input type="number" min={0} value={c.max_marketing_team_size} onChange={(e) => setCrit({ max_marketing_team_size: num(e.target.value) })} className={input} /></Field>
              </div>
            </section>

            <section className={card}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Scoring weights &amp; threshold</h3>
                <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${total === 100 ? "border-emerald-200 bg-emerald-50 text-emerald-600" : "border-rose-200 bg-rose-50 text-rose-600"}`}>Total weight {total}/100</span>
              </div>
              <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                {cfg.qualification_metrics.map((m, i) => (
                  <label key={i} className="flex items-center justify-between gap-3 text-sm text-slate-700">
                    <span className="min-w-0" title={m.description}>{m.name || m.id}</span>
                    <input type="number" min={0} max={100} value={m.weight} onChange={(e) => setMetric(i, { weight: Number(e.target.value) })} className="w-20 shrink-0 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-500 text-right" aria-label={`${m.name} weight`} />
                  </label>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap items-end gap-6">
                <Field label="Qualification threshold (0 to 100)" hint="Companies at or above this score, with no rejection rule, are shortlisted. Contacts are only looked up for them.">
                  <input type="number" min={0} max={100} value={cfg.pass_threshold} onChange={(e) => update({ pass_threshold: Number(e.target.value) })} className="w-28 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-500" />
                </Field>
              </div>
              <label className="mt-4 block text-sm">Automatic rejections <span className="text-xs text-slate-500">(one per line; a confirmed match rejects the company whatever it scores)</span>
                <textarea value={cfg.disqualifiers.join("\n")} onChange={(e) => update({ disqualifiers: lines(e.target.value) })} rows={4} className={input + " mt-1"} />
              </label>
              <details className="mt-4">
                <summary className="cursor-pointer text-xs font-medium text-indigo-600">Edit the scoring rules in detail (add, remove or reword a criterion)</summary>
                <div className="mt-2 space-y-3">
                  {cfg.qualification_metrics.map((m, i) => (
                    <div key={i} className="space-y-2 rounded-xl border bg-slate-50 p-3">
                      <div className="grid gap-2 sm:grid-cols-[160px_1fr_auto]">
                        <input value={m.id} onChange={(e) => setMetric(i, { id: e.target.value })} placeholder="id (snake_case)" className={input} />
                        <input value={m.name} onChange={(e) => setMetric(i, { name: e.target.value })} placeholder="Name" className={input} />
                        <button onClick={() => update({ qualification_metrics: cfg.qualification_metrics.filter((_, j) => j !== i) })} className="rounded-xl border border-rose-300 px-3 text-sm text-rose-700 hover:bg-rose-50">Remove</button>
                      </div>
                      <input value={m.description} onChange={(e) => setMetric(i, { description: e.target.value })} placeholder="Description" className={input} />
                      <textarea value={m.evaluation_hint} onChange={(e) => setMetric(i, { evaluation_hint: e.target.value })} placeholder="How points are awarded" rows={2} className={input} />
                    </div>
                  ))}
                  <button onClick={() => update({ qualification_metrics: [...cfg.qualification_metrics, { id: "", name: "", description: "", weight: 0, evaluation_hint: "" }] })} className="btn-secondary px-3 py-1.5 text-sm">+ Add criterion</button>
                  <p className="text-xs text-slate-500">The numbers (headcount, revenue, locations, team size, tools, geographies) come from the sections above, so these hints never need them. Without a Gemini key only the built-in criterion ids can be scored; a custom one scores 0.</p>
                </div>
              </details>
            </section>

            <section className={card}>
              <h3 className="mb-1 text-sm font-semibold">Decision-maker persona titles</h3>
              <p className="mb-2 text-xs text-slate-500">In priority order. Passed to Hunter.io when it looks up contacts, and used to rank who to email.</p>
              <TagInput value={cfg.target_poc_titles} onChange={(v) => update({ target_poc_titles: v })} placeholder="Managing Partner" ariaLabel="Decision-maker titles" />
            </section>
          </>
        )}
      </div>
    </div>
  );
}
