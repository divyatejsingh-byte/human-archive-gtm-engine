"use client";
import { useMemo, useState } from "react";
import type { Company } from "@/lib/ui-types";
import { applyDemoIcp, hasFilters, parseDemoIcp, type DemoFilters, EMPTY_FILTERS } from "@/lib/demo-icp";
import { DEFAULT_CRITERIA } from "../config/icp-rules";

const EXAMPLES = [
  "Firms with 15+ offices",
  "More than 500 attorneys and recent growth",
  "Firms that name NetDocuments or iManage in public sources, no Taft",
  "10 to 25 offices, revenue over $300M",
];

/** Demo Step 01: describe the ICP in plain English; the filters are applied to the static demo firms. Everything stays in this browser tab. */
export default function DemoIcpStep({ all, filters, onFilters }: { all: Company[]; filters: DemoFilters; onFilters: (f: DemoFilters) => void }) {
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<{ understood: string[]; ignored: string[] } | null>(null);
  const [showDropped, setShowDropped] = useState(false);
  const knownTools = useMemo(() => [...new Set(all.flatMap((c) => c.detectedTools))], [all]);
  const names = useMemo(() => all.map((c) => c.name), [all]);
  const { kept, dropped } = useMemo(() => applyDemoIcp(all, filters), [all, filters]);

  function apply(input = text) {
    if (!input.trim()) return;
    const r = parseDemoIcp(input, knownTools, names, filters);
    onFilters(r.filters);
    setMsg({ understood: r.understood, ignored: r.ignored });
    setText("");
  }
  const chips: { label: string; clear: () => void }[] = [];
  const set = (patch: Partial<DemoFilters>) => onFilters({ ...filters, ...patch });
  if (filters.minOffices != null) chips.push({ label: `${filters.minOffices}+ offices`, clear: () => set({ minOffices: undefined }) });
  if (filters.maxOffices != null) chips.push({ label: `at most ${filters.maxOffices} offices`, clear: () => set({ maxOffices: undefined }) });
  if (filters.minStaff != null) chips.push({ label: `${filters.minStaff.toLocaleString("en-US")}+ people`, clear: () => set({ minStaff: undefined }) });
  if (filters.maxStaff != null) chips.push({ label: `at most ${filters.maxStaff.toLocaleString("en-US")} people`, clear: () => set({ maxStaff: undefined }) });
  if (filters.minRevenueM != null) chips.push({ label: `revenue over $${filters.minRevenueM}M`, clear: () => set({ minRevenueM: undefined }) });
  for (const t of filters.tools) chips.push({ label: `names ${t.split(" (")[0]}`, clear: () => set({ tools: filters.tools.filter((x) => x !== t) }) });
  if (filters.requireGrowth) chips.push({ label: "recent growth signal", clear: () => set({ requireGrowth: false }) });
  for (const x of filters.exclude) chips.push({ label: `exclude ${x.split(" ")[0]}`, clear: () => set({ exclude: filters.exclude.filter((y) => y !== x) }) });

  const c = DEFAULT_CRITERIA;
  return (
    <div className="page">
      <div className="eyebrow">Step 01</div>
      <h1 className="page-title mt-1">Define ICP</h1>
      <p className="page-lead">Say who you want to sell to in plain English. In this demo the words filter the verified law firms; nothing is saved anywhere.</p>

      <section className="section">
        <h2 className="text-[15px]">Describe who you want to sell to</h2>
        <form onSubmit={(e) => { e.preventDefault(); apply(); }} className="card mt-3 p-4">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder='e.g. "Firms with 15+ offices and a recent growth announcement, no Taft"' className="w-full rounded-lg border px-3 py-2 text-sm" aria-label="Describe your ideal customer" />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="submit" disabled={!text.trim()} className="btn-primary px-4 py-2 text-sm">Apply to the demo firms</button>
            {hasFilters(filters) && <button type="button" onClick={() => { onFilters(EMPTY_FILTERS); setMsg(null); }} className="text-[13px] text-slate-600 underline">Clear all</button>}
            <span className="text-xs text-slate-500">Understands offices, headcount, revenue, named technology, growth and &quot;exclude&quot;.</span>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {EXAMPLES.map((ex) => <button key={ex} type="button" onClick={() => apply(ex)} className="rounded-full border px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-100">{ex}</button>)}
          </div>
        </form>
        {msg && (
          <div className="mt-3 space-y-1 text-[13px]">
            {msg.understood.length > 0 && <p className="text-slate-700">Understood: {msg.understood.join(", ")}.</p>}
            {msg.ignored.length > 0 && <p className="text-amber-700">Not understood, so left out: {msg.ignored.join("; ")}.</p>}
          </div>
        )}
      </section>

      <section className="section">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[15px]">Current ICP</h2>
          <span className="text-[13px] text-slate-600"><b className="font-medium text-ink">{kept.length}</b> of {all.length} firms match</span>
        </div>
        <p className="mt-2 text-[14px] text-slate-700">Legal firms headquartered in the United States, {c.min_employees} to {c.max_employees.toLocaleString("en-US")} employees, over ${c.min_revenue_usd_m}M revenue and at least {c.min_locations} offices{chips.length ? ", narrowed by your filters:" : "."}</p>
        {chips.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {chips.map((ch) => <button key={ch.label} onClick={ch.clear} className="pill pill-brand" title="Remove this filter">{ch.label} ×</button>)}
          </div>
        )}
        {dropped.length > 0 && (
          <div className="mt-4">
            <button onClick={() => setShowDropped((v) => !v)} className="text-[13px] text-slate-600 underline">{showDropped ? "Hide" : "Show"} the {dropped.length} firm{dropped.length === 1 ? "" : "s"} filtered out</button>
            {showDropped && <ul className="card mt-2 divide-y text-[13px]">{dropped.map((d) => <li key={d.company.id} className="flex justify-between gap-3 px-4 py-2"><span className="text-ink">{d.company.name}</span><span className="text-slate-500">{d.reason}</span></li>)}</ul>}
          </div>
        )}
      </section>

      <details className="card section group">
        <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-[14px] font-medium text-ink [&::-webkit-details-marker]:hidden">Raw parameters<span className="text-xs font-normal text-slate-500">The demo&apos;s fixed baseline rules</span></summary>
        <dl className="facts-grid grid grid-cols-[180px_minmax(0,1fr)] gap-x-4 gap-y-2 border-t px-4 py-4 text-[13px]">
          <dt className="text-slate-500">Industry</dt><dd>Legal</dd>
          <dt className="text-slate-500">Geography</dt><dd>United States</dd>
          <dt className="text-slate-500">Employees</dt><dd>{c.min_employees} to {c.max_employees.toLocaleString("en-US")}</dd>
          <dt className="text-slate-500">Revenue</dt><dd>Over ${c.min_revenue_usd_m}M</dd>
          <dt className="text-slate-500">Offices</dt><dd>{c.min_locations} or more</dd>
          <dt className="text-slate-500">Marketing team</dt><dd>{c.max_marketing_team_size} people or fewer</dd>
          <dt className="text-slate-500">Watched tools</dt><dd>{c.legacy_tools_watched.join(", ")}</dd>
        </dl>
      </details>
    </div>
  );
}
