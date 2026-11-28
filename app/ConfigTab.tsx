"use client";

import { useCallback, useEffect, useState } from "react";
import TagInput from "./TagInput";
import IcpChat from "./IcpChat";
import type { IcpCriteria } from "../config/icp-rules";
import type { ProposedChange } from "../lib/icp-assist";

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

const input = "w-full rounded-lg border px-3 py-2 text-sm";
const snake = (label: string, taken: Set<string>) => {
  let k = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  if (!/^[a-z]/.test(k)) k = `x_${k}`;
  let out = k || "industry";
  for (let i = 2; taken.has(out); i++) out = `${k}_${i}`;
  return out;
};
const union = (a: string[], b: string[]) => {
  const have = new Set(a.map((x) => x.toLowerCase()));
  return [...a, ...b.filter((x) => !have.has(x.toLowerCase()))];
};
const n0 = (n: number) => n.toLocaleString("en-US");
const joinWords = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** One plain sentence describing the ICP as it currently stands in the form. */
function summarise(cfg: Rules): string {
  const c = cfg.criteria;
  const labels = cfg.target_verticals.filter((v) => v.key !== "other").map((v) => v.label);
  const shown = labels.length > 6 ? [...labels.slice(0, 6), `${labels.length - 6} more`] : labels;
  const size = c.max_employees > 0 ? `${n0(c.min_employees)} to ${n0(c.max_employees)} employees` : `${n0(c.min_employees)}+ employees`;
  const revenue = c.max_revenue_usd_m > 0 ? `revenue between $${n0(c.min_revenue_usd_m)}M and $${n0(c.max_revenue_usd_m)}M` : c.min_revenue_usd_m > 0 ? `revenue above $${n0(c.min_revenue_usd_m)}M` : "no revenue floor";
  const offices = c.min_locations > 0 ? `at least ${c.min_locations} office${c.min_locations === 1 ? "" : "s"}` : "any number of offices";
  return `${labels.length ? `${joinWords(shown)} firms` : "Companies"} headquartered in ${joinWords(c.target_geographies) || "any country"}, with ${size}, ${revenue} and ${offices}.`;
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm text-slate-700">
      <span className="font-medium text-ink">{label}</span>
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
  /** The industry list for a given set of labels: keeps existing entries (and their email angles), adds new ones, keeps "other" last. */
  function buildVerticals(labels: string[]): Vertical[] {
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
    return [...keep.filter((v) => v.key !== "other"), ...added, ...other];
  }
  const setIndustries = (labels: string[]) => update({ target_verticals: buildVerticals(labels) });

  /** Puts the assistant's proposal into the form. Does not save. */
  function applyChanges(changes: ProposedChange[]) {
    const crit: Record<string, unknown> = { ...c };
    let labels = industryLabels;
    for (const ch of changes) {
      if (ch.field === "target_verticals") labels = union(labels, ch.add ?? []);
      else if (ch.kind === "number" && typeof ch.value === "number") crit[ch.field] = ch.value;
      else if (ch.field === "target_geographies" && Array.isArray(ch.value) && ch.value.length) { crit.target_geographies = ch.value; crit.country = ch.value[0]; }
      else if (ch.mode === "add" && ch.add?.length) crit[ch.field] = union((crit[ch.field] as string[]) ?? [], ch.add);
    }
    update({ criteria: crit as unknown as IcpCriteria, target_verticals: buildVerticals(labels) });
    setToast({ msg: "Applied to the form below. Review it, then press Save." });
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
    <div className="min-h-0 flex-1 overflow-auto">
      <div className="page space-y-8">
        <header>
          <p className="eyebrow">Step 01</p>
          <h1 className="page-title mt-1">Define ICP</h1>
          <p className="page-lead">Say who you want to sell to in your own words, check what we understood, then save. The next search, scan, score and contact lookup uses it.</p>
        </header>

        <section aria-labelledby="icp-describe">
          <h2 id="icp-describe" className="text-lg">Describe who you want to sell to</h2>
          <div className="mt-3 max-w-3xl">
            <IcpChat
              criteria={c}
              industries={industryLabels}
              onApply={applyChanges}
              onAddSector={(label) => setIndustries(union(industryLabels, [label]))}
              onAddKeyword={(kw) => setCrit({ discovery_keywords: union(c.discovery_keywords, [kw]) })}
            />
          </div>
        </section>

        <section aria-labelledby="icp-current">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="icp-current" className="text-lg">Current ICP</h2>
            {dirty && <span className="pill pill-warn">Unsaved changes</span>}
          </div>
          <p className="mt-2 max-w-3xl text-[15px] text-ink">{summarise(cfg)}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button onClick={save} disabled={!!busy || !dirty} className="btn-primary px-4 py-1.5 text-sm">{busy === "save" ? "Saving…" : "Save ICP Config"}</button>
            <button onClick={requalify} disabled={!!busy} className="btn-secondary px-3 py-1.5 text-sm">{busy === "requal" ? "Re-scoring…" : "Re-run qualification on all scraped leads"}</button>
            <button onClick={reset} disabled={!!busy} className="btn-secondary px-3 py-1.5 text-sm">Reset to Sortment Default ICP</button>
          </div>

          {errors.length > 0 && <ul className="mt-4 list-disc rounded-lg border border-rose-200 bg-rose-50 p-3 pl-7 text-sm text-rose-700">{errors.map((e) => <li key={e}>{e}</li>)}</ul>}

          {summary && (
            <div className="card mt-4 p-4 text-sm">
              <p className="font-medium text-ink">Last re-qualification: {summary.total} leads scored at threshold {summary.threshold}; {changed.length} changed</p>
              <ul className="mt-1 space-y-0.5 text-xs text-slate-600">
                {summary.results.map((r) => (
                  <li key={r.id}>{r.name}: {r.error ? <span className="text-rose-600">{r.error}</span> : <>{r.before ?? "–"} to <span className="font-medium text-ink">{r.after}</span> ({r.from ?? "new"} to <span className="font-medium text-ink">{r.to}</span>)</>}</li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-slate-500">Leads that dropped below the threshold keep any existing contacts and drafts for your review; no new Hunter credits are spent here. Leads that newly pass are enriched on the next scan.</p>
            </div>
          )}
        </section>

        <section>
          <details className="card">
            <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-5 py-4">
              <span className="text-sm font-medium text-ink">Raw parameters</span>
              <span className="text-xs text-slate-500">Thresholds, scoring weights, exclusion lists, industry email angles and the full JSON</span>
            </summary>
            <div className="space-y-6 border-t p-5">
              <div className="flex rounded-lg border p-0.5 text-sm w-fit">
                {(["form", "json"] as const).map((v) => (
                  <button key={v} onClick={() => { if (v === "json") setJsonText(JSON.stringify(cfg, null, 2)); setView(v); }} className={`rounded-md px-3 py-1 ${view === v ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:text-ink"}`} aria-pressed={view === v}>{v === "form" ? "Form" : "JSON editor"}</button>
                ))}
              </div>

              {view === "json" ? (
                <div className="space-y-2">
                  <textarea value={jsonText} onChange={(e) => setJsonText(e.target.value)} spellCheck={false} rows={32} className="w-full rounded-lg border p-2 font-mono text-xs" />
                  <button onClick={applyJson} className="btn-secondary px-3 py-1.5 text-sm">Load JSON into form</button>
                  <span className="ml-2 text-xs text-slate-500">Then click Save ICP Config to validate (scoring weights must total 100) and apply.</span>
                </div>
              ) : (
                <>
                  <div className="space-y-4">
                    <p className="eyebrow">Firmographics and bounds</p>
                    <Field label="Target geographies" hint="Headquarters countries that fit, for example US. Used to search, to score and to reject. The first one is the main one.">
                      <TagInput value={c.target_geographies} onChange={(v) => setCrit({ target_geographies: v, country: v[0] ?? c.country })} placeholder="US" ariaLabel="Target geographies" />
                    </Field>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <Field label="Minimum headcount"><input type="number" min={0} value={c.min_employees} onChange={(e) => setCrit({ min_employees: num(e.target.value) })} className={input} /></Field>
                      <Field label="Maximum headcount" hint="0 = no upper limit"><input type="number" min={0} value={c.max_employees} onChange={(e) => setCrit({ max_employees: num(e.target.value) })} className={input} /></Field>
                      <Field label="Minimum locations" hint="Offices for full multi-location points"><input type="number" min={0} value={c.min_locations} onChange={(e) => setCrit({ min_locations: num(e.target.value) })} className={input} /></Field>
                      <Field label="Minimum revenue ($M)" hint="Revenue must be above this"><input type="number" min={0} value={c.min_revenue_usd_m} onChange={(e) => setCrit({ min_revenue_usd_m: num(e.target.value) })} className={input} /></Field>
                      <Field label="Maximum revenue ($M)" hint="0 = no upper limit"><input type="number" min={0} value={c.max_revenue_usd_m} onChange={(e) => setCrit({ max_revenue_usd_m: num(e.target.value) })} className={input} /></Field>
                    </div>
                  </div>

                  <div className="space-y-4 border-t pt-6">
                    <p className="eyebrow">Target industries and search keywords</p>
                    <Field label="Target industries" hint="Add or remove an industry. Each one is searched for and scored as a fit.">
                      <TagInput value={industryLabels} onChange={setIndustries} placeholder="Accounting" ariaLabel="Target industries" />
                    </Field>
                    <Field label="Discovery keywords" hint="Steer Gemini, Google (Serper) and Hunter Discover when you click Find 10 new companies.">
                      <TagInput value={c.discovery_keywords} onChange={(v) => setCrit({ discovery_keywords: v })} placeholder="tax" ariaLabel="Discovery keywords" />
                    </Field>
                    <details>
                      <summary className="cursor-pointer text-sm text-indigo-700">Industry email angles (what the drafted email says for each industry)</summary>
                      <div className="mt-3 space-y-3">
                        {cfg.target_verticals.map((v, i) => (
                          <div key={i} className="space-y-2 rounded-lg border bg-slate-50 p-3">
                            <div className="grid gap-2 sm:grid-cols-[200px_1fr]">
                              <input value={v.key} disabled title="Internal key" className={input + " text-slate-500"} readOnly />
                              <input value={v.label} onChange={(e) => setVertical(i, { label: e.target.value })} placeholder="Label" className={input} />
                            </div>
                            <textarea value={v.industry_context_prompt} onChange={(e) => setVertical(i, { industry_context_prompt: e.target.value })} rows={3} className={input} />
                          </div>
                        ))}
                      </div>
                    </details>
                  </div>

                  <div className="space-y-4 border-t pt-6">
                    <p className="eyebrow">Exclusion rules</p>
                    <Field label="Excluded domains" hint="Never scanned and never a fit: mega-firms and associations. A brand's other country sites (kpmg.ca) are skipped too.">
                      <TagInput value={c.excluded_domains} onChange={(v) => setCrit({ excluded_domains: v })} placeholder="kpmg.com" ariaLabel="Excluded domains" />
                    </Field>
                    <Field label="Excluded keywords" hint="A company whose name or website address contains one of these words is skipped.">
                      <TagInput value={c.excluded_keywords} onChange={(v) => setCrit({ excluded_keywords: v })} placeholder="government" ariaLabel="Excluded keywords" />
                    </Field>
                  </div>

                  <div className="space-y-4 border-t pt-6">
                    <p className="eyebrow">Tech stack and lean marketing signals</p>
                    <Field label="Legacy tools watched" hint="Tools that signal scattered client data. The scraper and the extractor look for these by name.">
                      <TagInput value={c.legacy_tools_watched} onChange={(v) => setCrit({ legacy_tools_watched: v })} placeholder="Karbon" ariaLabel="Legacy tools watched" />
                    </Field>
                    <div className="max-w-xs">
                      <Field label="Maximum marketing team size" hint="A team this small or smaller counts as lean marketing"><input type="number" min={0} value={c.max_marketing_team_size} onChange={(e) => setCrit({ max_marketing_team_size: num(e.target.value) })} className={input} /></Field>
                    </div>
                  </div>

                  <div className="space-y-4 border-t pt-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="eyebrow">Scoring weights and threshold</p>
                      <span className={`pill ${total === 100 ? "pill-ok" : "pill-warn"}`}>Total weight {total}/100</span>
                    </div>
                    <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                      {cfg.qualification_metrics.map((m, i) => (
                        <label key={i} className="flex items-center justify-between gap-3 text-sm text-slate-700">
                          <span className="min-w-0" title={m.description}>{m.name || m.id}</span>
                          <input type="number" min={0} max={100} value={m.weight} onChange={(e) => setMetric(i, { weight: Number(e.target.value) })} className="w-20 shrink-0 rounded-lg border px-3 py-2 text-right text-sm" aria-label={`${m.name} weight`} />
                        </label>
                      ))}
                    </div>
                    <Field label="Qualification threshold (0 to 100)" hint="Companies at or above this score, with no rejection rule, are shortlisted. Contacts are only looked up for them.">
                      <input type="number" min={0} max={100} value={cfg.pass_threshold} onChange={(e) => update({ pass_threshold: Number(e.target.value) })} className="w-28 rounded-lg border px-3 py-2 text-sm" />
                    </Field>
                    <label className="block text-sm text-slate-700">
                      <span className="font-medium text-ink">Automatic rejections</span> <span className="text-xs text-slate-500">(one per line; a confirmed match rejects the company whatever it scores)</span>
                      <textarea value={cfg.disqualifiers.join("\n")} onChange={(e) => update({ disqualifiers: lines(e.target.value) })} rows={4} className={input + " mt-1"} />
                    </label>
                    <details>
                      <summary className="cursor-pointer text-sm text-indigo-700">Edit the scoring rules in detail (add, remove or reword a criterion)</summary>
                      <div className="mt-3 space-y-3">
                        {cfg.qualification_metrics.map((m, i) => (
                          <div key={i} className="space-y-2 rounded-lg border bg-slate-50 p-3">
                            <div className="grid gap-2 sm:grid-cols-[160px_1fr_auto]">
                              <input value={m.id} onChange={(e) => setMetric(i, { id: e.target.value })} placeholder="id (snake_case)" className={input} />
                              <input value={m.name} onChange={(e) => setMetric(i, { name: e.target.value })} placeholder="Name" className={input} />
                              <button onClick={() => update({ qualification_metrics: cfg.qualification_metrics.filter((_, j) => j !== i) })} className="btn-secondary px-3 text-sm">Remove</button>
                            </div>
                            <input value={m.description} onChange={(e) => setMetric(i, { description: e.target.value })} placeholder="Description" className={input} />
                            <textarea value={m.evaluation_hint} onChange={(e) => setMetric(i, { evaluation_hint: e.target.value })} placeholder="How points are awarded" rows={2} className={input} />
                          </div>
                        ))}
                        <button onClick={() => update({ qualification_metrics: [...cfg.qualification_metrics, { id: "", name: "", description: "", weight: 0, evaluation_hint: "" }] })} className="btn-secondary px-3 py-1.5 text-sm">+ Add criterion</button>
                        <p className="text-xs text-slate-500">The numbers (headcount, revenue, locations, team size, tools, geographies) come from the sections above, so these hints never need them. Without a Gemini key only the built-in criterion ids can be scored; a custom one scores 0.</p>
                      </div>
                    </details>
                  </div>

                  <div className="space-y-2 border-t pt-6">
                    <p className="eyebrow">Decision-maker persona titles</p>
                    <p className="text-xs text-slate-500">In priority order. Passed to Hunter.io when it looks up contacts, and used to rank who to email.</p>
                    <TagInput value={cfg.target_poc_titles} onChange={(v) => update({ target_poc_titles: v })} placeholder="Managing Partner" ariaLabel="Decision-maker titles" />
                  </div>
                </>
              )}
            </div>
          </details>
        </section>
      </div>
    </div>
  );
}
