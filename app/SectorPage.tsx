"use client";

import { useCallback, useEffect, useState } from "react";
import type { Company } from "./page";
import { CompanyAvatar, EmptyArt } from "./Visuals";
import { DwBadge, fmtRevenue, verifLabel } from "./Badges";
import SectorDialog, { Criteria, DialogMode } from "./SectorDialog";

export interface SectorSummary {
  nicheKey: string; label: string; status: string; criteria: Criteria; total: number; done: number; found: number; skippedExisting: number; failed: number;
  currentDomain: string | null; creditsUsed: number; error: string | null; createdAt: string; finishedAt: string | null; companyCount: number; goodFitCount: number;
}
interface Detail { search: SectorSummary; companies: Company[]; candidates: Record<string, number> }

const money = (m: number) => (m >= 1000 ? `$${m / 1000}B` : `$${m}M`);

export default function SectorPage({ nicheKey, baseline, serper, maxPerSearch, onBack, onOpenCompany, onChanged, setToast }: {
  nicheKey: string;
  baseline: Criteria;
  serper: boolean;
  maxPerSearch: number;
  onBack: () => void;
  onOpenCompany: (id: string) => void;
  onChanged: () => void;
  setToast: (t: { msg: string; err?: boolean }) => void;
}) {
  const [data, setData] = useState<Detail | null>(null);
  const [missing, setMissing] = useState(false);
  const [filter, setFilter] = useState<"all" | "good" | "bad">("all");
  const [dialog, setDialog] = useState<DialogMode | null>(null);
  const [working, setWorking] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/sectors?key=${encodeURIComponent(nicheKey)}`, { cache: "no-store" });
      if (r.status === 401) { window.location.href = "/login"; return; }
      if (r.status === 404) { setMissing(true); return; }
      if (!r.ok) return; // keep the last good data
      setData(await r.json());
    } catch { /* offline for a moment: keep the last good data */ }
  }, [nicheKey]);
  const running = data?.search.status === "running";
  useEffect(() => {
    load();
    const t = setInterval(load, running ? 3000 : 20000);
    return () => clearInterval(t);
  }, [load, running]);

  async function findContacts(ids: string[], label: string) {
    setWorking(label);
    const r = await fetch("/api/pipeline", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ companyIds: ids }) });
    const d = await r.json().catch(() => ({}));
    setWorking(null);
    if (!r.ok) { setToast({ msg: d.error ?? "Failed", err: true }); return; }
    const found = (d.results as { log: string[] }[]).filter((x) => x.log.some((l) => /enriched/.test(l) && !/0 contact/.test(l))).length;
    setToast({ msg: `Contact search finished for ${ids.length} ${ids.length === 1 ? "company" : "companies"}: contacts found for ${found}. Companies searched before were not charged again.` });
    await load();
    onChanged();
  }

  if (missing) return <div className="p-8 text-sm text-slate-600">This industry has not been searched yet. <button onClick={onBack} className="underline">Go back</button></div>;
  if (!data) return <div className="p-8 text-sm text-slate-500">Loading…</div>;
  const s = data.search;
  const all = [...data.companies].sort((a, b) => (b.icpScore ?? -1) - (a.icpScore ?? -1));
  const good = all.filter((c) => c.shortlistStatus === "shortlisted");
  const rows = all.filter((c) => (filter === "good" ? c.shortlistStatus === "shortlisted" : filter === "bad" ? c.shortlistStatus !== "shortlisted" : true));
  const toLookUp = good.filter((c) => !c.hunterEnrichedAt && !c.contacts.length);
  const pct = s.total ? Math.round((s.done / s.total) * 100) : 0;

  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <div className="page">
        <button onClick={onBack} className="btn-secondary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-sm"><svg aria-hidden viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M13 8H3M7 4L3 8l4 4" /></svg>Back to competitors</button>

        <div className="mt-3 flex flex-wrap items-start gap-4">
          <div className="max-w-2xl">
            <span className="pill pill-step">Industry results</span>
            <h2 className="mt-2 text-2xl leading-tight">{s.label}</h2>
            <p className="mt-2 text-[15px] text-slate-600">Companies we found for this industry, scored against your target audience. Find contact details only for the ones you want.</p>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <span className="pill pill-neutral">Revenue over {money(s.criteria.min_revenue_usd_m)}</span>
              <span className="pill pill-neutral">{s.criteria.min_employees}+ employees</span>
              <span className="pill pill-neutral">Based in {s.criteria.country === "US" ? "the USA" : s.criteria.country}</span>
              <span className="pill pill-ok">Data warehouse highlighted, not required</span>
            </div>
          </div>
          <div className="ml-auto flex flex-wrap gap-2">
            <button onClick={() => setDialog("edit")} className="btn-secondary px-4 py-2 text-sm">Edit audience rules for this industry</button>
            <button onClick={() => setDialog("more")} disabled={running} className="btn-secondary px-4 py-2 text-sm" title="Finds new companies only. Ones you already have are skipped.">Search for more companies</button>
            <button onClick={() => findContacts(toLookUp.map((c) => c.id), "all")} disabled={!!working || running || !toLookUp.length} className="btn-accent px-5 py-2 text-sm" title="Uses contact-lookup credits only for good fits that have not been looked up before">
              {working === "all" ? "Looking up…" : `Find contact details for all good fits (${toLookUp.length})`}
            </button>
          </div>
        </div>

        {/* progress */}
        {running && (
          <div className="mt-5 rounded-2xl border border-accent/30 bg-tint p-4">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-ink">{s.total ? `Checking companies: ${s.done} of ${s.total}` : "Searching the web for companies…"}</span>
              <span className="text-xs text-slate-600">{s.currentDomain ?? ""}</span>
            </div>
            <div className="mt-2 h-2 rounded-full bg-white"><div className="h-2 rounded-full bg-accent transition-all" style={{ width: `${s.total ? pct : 8}%` }} /></div>
            <p className="mt-2 text-xs text-slate-600">This runs in the background. You can leave this page and come back; results keep arriving.</p>
          </div>
        )}
        {s.status === "failed" && <p className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{s.error ?? "The search stopped."} Use &quot;Search for more companies&quot; to continue; companies already searched are not repeated.</p>}

        {/* stats */}
        <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            ["Companies found", s.companyCount, "read and scored"],
            ["Good fit", s.goodFitCount, "match your audience"],
            ["Skipped", s.skippedExisting, "already known, not checked again"],
            ["Searches used", s.creditsUsed, "web searches used so far"],
          ].map(([l, v, h]) => (
            <div key={String(l)} className="card p-4">
              <div className="text-sm text-slate-600">{l}</div>
              <div className="mt-1 font-display text-4xl font-semibold tabular-nums tracking-[-0.03em] text-ink">{v}</div>
              <div className="mt-1 text-xs text-meta">{h}</div>
            </div>
          ))}
        </div>

        {/* table */}
        <div className="card mt-5">
          <div className="flex flex-wrap items-center gap-2 border-b p-3">
            {([["all", "All", all.length], ["good", "Good fit", good.length], ["bad", "Not a fit", all.length - good.length]] as const).map(([k, l, n]) => (
              <button key={k} onClick={() => setFilter(k)} className={`rounded-full px-3.5 py-1.5 text-sm font-medium ${filter === k ? "bg-accent text-white shadow-card" : "text-slate-600 hover:bg-tint hover:text-accent-text"}`}>{l} <span className="text-meta">{n}</span></button>
            ))}
            <span className="ml-auto text-xs text-meta">Contact lookups only run when you click.</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase">
                <tr><th className="px-3 py-2">Company</th><th>Fit</th><th>Size</th><th>HQ</th><th>Data warehouse</th><th>Contact</th><th className="pr-3 text-right">Next step</th></tr>
              </thead>
              <tbody>
                {rows.map((c) => {
                  const p = c.contacts.find((k) => k.isPrimary) ?? c.contacts[0];
                  const ok = c.shortlistStatus === "shortlisted";
                  return (
                    <tr key={c.id} className="border-t align-top hover:bg-slate-50">
                      <td className="px-3 py-2.5">
                        <div className="flex items-start gap-2.5"><CompanyAvatar name={c.name} domain={c.domain} size={30} />
                          <div className="min-w-0"><div className="font-medium text-ink">{c.name.length > 46 ? c.name.slice(0, 45) + "…" : c.name}</div><a className="text-xs text-accent-text hover:underline" href={`https://${c.domain}`} target="_blank" rel="noreferrer">{c.domain}</a></div>
                        </div>
                      </td>
                      <td><span className={`pill ${ok ? "pill-ok" : "pill-bad"}`} title={c.scoreBreakdown?.disqualifiers.map((d) => d.rule).join("; ") || undefined}>{c.icpScore ?? "–"} · {ok ? "good fit" : "not a fit"}</span></td>
                      <td className="pr-2 text-xs text-slate-700">
                        <div>{c.employeeCount != null ? `${c.employeeCount.toLocaleString("en-US")} employees` : <span className="text-meta">employees unknown</span>}</div>
                        <div className="text-meta">{c.revenueUsdM != null ? `${fmtRevenue(c.revenueUsdM)} revenue${c.revenueBasis === "estimated" ? " (est.)" : ""}` : "revenue not stated"}</div>
                      </td>
                      <td className="pr-2 text-xs text-slate-700">{c.hqCountry ? (c.hqCountry === "US" ? "USA" : c.hqCountry) : <span className="text-meta">unknown</span>}</td>
                      <td><DwBadge has={c.hasDataWarehouse} note={c.dataWarehouseNote} /></td>
                      <td className="pr-2 text-xs">{p ? <><div className="text-ink">{p.name}</div><div className="text-meta">{p.role}</div><span className={`mt-0.5 inline-block ${p.verificationStatus === "valid" ? "text-emerald-600" : p.verificationStatus === "invalid" ? "text-rose-600" : "text-amber-600"}`}>{verifLabel(p.verificationStatus)}</span></> : c.hunterEnrichedAt ? <span className="text-meta">none found</span> : <span className="text-meta">not looked up</span>}</td>
                      <td className="pr-3 text-right">
                        {c.draft ? <button onClick={() => onOpenCompany(c.id)} className="btn-secondary px-3 py-1.5 text-xs">Open email →</button>
                          : p ? <button onClick={() => onOpenCompany(c.id)} className="btn-secondary px-3 py-1.5 text-xs">Review →</button>
                          : c.hunterEnrichedAt ? <span className="text-xs text-meta">No contact found</span>
                          : ok ? <button onClick={() => findContacts([c.id], c.id)} disabled={!!working || running} className="btn-accent px-3 py-1.5 text-xs">{working === c.id ? "Looking up…" : "Find contacts"}</button>
                          : <span className="text-xs text-meta">Not a fit</span>}
                      </td>
                    </tr>
                  );
                })}
                {!rows.length && <tr><td colSpan={7}><EmptyArt title={running ? "Searching…" : "No companies here"} hint={running ? "Companies appear as each one is checked." : "Nothing matches this filter."} /></td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        <p className="mt-3 text-xs text-meta">We never search a company twice: anything already in your pipeline or found in an earlier search is skipped. {s.failed > 0 ? `${s.failed} site${s.failed === 1 ? "" : "s"} could not be reached.` : ""}</p>
      </div>

      {dialog && (
        <SectorDialog mode={dialog} label={s.label} nicheKey={nicheKey} baseline={baseline} current={s.criteria} serper={serper} maxPerSearch={maxPerSearch}
          onClose={() => setDialog(null)} onDone={() => { setDialog(null); load(); onChanged(); }} setToast={setToast} />
      )}
    </div>
  );
}
