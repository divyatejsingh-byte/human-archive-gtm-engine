"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import OpportunityMap, { SectorStatus } from "./OpportunityMap";
import SectorDialog, { Criteria } from "./SectorDialog";
import { CompanyAvatar } from "./Visuals";

interface Item { title: string; detail: string; evidence_competitors: string[] }
interface Quote { quote: string; source: string; source_url: string; theme: string; added_at?: string; new_in_sync?: boolean }
interface SyncInfo { autoSyncEnabled: boolean; lastFullSyncAt: string | null; intervalDays: number; dueCount: number; nextSyncAt: string | null }
interface CaseStudy { client_name: string; vertical: string; claimed_outcome: string; source_url: string }
interface Competitor {
  id: string; name: string; domain: string; category: string; isSeed: boolean; seedNotes: string | null;
  targetIcpSummary: string | null; pricingModelSummary: string | null;
  caseStudies: CaseStudy[]; strongPoints: string[]; weakPoints: string[]; reviewQuotes: Quote[];
  sortmentWedge: string | null; whitespaceScore: number | null; whitespaceRationale: string | null;
  analysisSource: string; status: string; lastError: string | null; pagesCount: number; reviewCount: number; lastAnalyzedAt: string | null;
  sources: { id: string; url: string; kind: string; themes: string[] }[];
  sectorsServed: string[]; nextSyncAt: string | null; due: boolean;
}
interface Whitespace {
  underservedSegments: Item[]; unmetProductGaps: Item[]; pricingModelGaps: Item[]; recommendedGtmWedges: Item[];
  summary: string | null; source: string; synthesizedAt: string;
}
interface Run { id: string; status: string; total: number; done: number; currentName: string | null; errors: string[] }
interface Data { categories: Record<string, string>; gemini: boolean; competitors: Competitor[]; whitespace: Whitespace | null; run: Run | null; sync: SyncInfo }

/* Sector grouping for the filter and pill emphasis. Traditional-service sectors get the brand (indigo) pill: that's Sortment's beachhead. */
const TRADITIONAL_RE = /(home services|hvac|plumb|electrical|roofing|accounting|cpa|law firm|legal|insurance|financial advis|local services|solo|mid-size)/i;
const GROUPS: Record<string, RegExp> = {
  consumer: /(consumer|ai compan|d2c|e-?commerce|creator|mobile|gaming|fintech)/i,
  traditional: TRADITIONAL_RE,
  enterprise: /(enterprise|fortune|b2b|saas|data-mature|mid-market|tech startups|warehouse-first|healthcare|financial services)/i,
};
const SECTOR_FILTERS: [string, string][] = [["all", "All Sectors"], ["consumer", "Consumer Tech & AI"], ["traditional", "Traditional Services"], ["enterprise", "Enterprise SaaS"]];
const inGroup = (tags: string[], g: string) => g === "all" || tags.some((t) => GROUPS[g]?.test(t));

function SectorPills({ tags, className = "" }: { tags: string[]; className?: string }) {
  if (!tags.length) return <span className="text-xs text-slate-400">not yet identified</span>;
  return (
    <div className={`flex flex-wrap gap-1 ${className}`}>
      {tags.map((t) => (
        <span key={t} className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium ${TRADITIONAL_RE.test(t) ? "border-indigo-200 bg-indigo-50 text-indigo-600" : "border-slate-200 bg-slate-50 text-slate-600"}`}>{t}</span>
      ))}
    </div>
  );
}

function until(iso: string | null): string {
  if (!iso) return "–";
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "due now";
  const d = Math.floor(ms / 86_400_000), h = Math.floor((ms % 86_400_000) / 3_600_000);
  return `in ${d ? `${d}d ` : ""}${h}h`;
}

const THEME_LABEL: Record<string, string> = {
  steep_learning_curve: "Steep learning curve", implementation_time: "Long implementation", shelfware: "Unused features / shelfware",
  pricing_overages: "Pricing overages / contracts", syncing_issues: "Syncing issues", poor_deliverability: "Poor deliverability",
};
const CAT_COLOR: Record<string, string> = {
  enterprise_martech: "bg-indigo-50 text-indigo-600 border border-indigo-200", warehouse_native: "bg-violet-50 text-violet-700 border border-violet-200",
  vertical_incumbent: "bg-slate-100 text-slate-700 border border-slate-200", smb_email_crm: "bg-white text-slate-600 border border-slate-300",
};
const SOURCE_BADGE: Record<string, { label: string; cls: string; title: string }> = {
  starter: { label: "starter · unverified", cls: "bg-amber-50 text-amber-600 border border-amber-200", title: "Hypotheses from your brief. Refresh to ground them in real pages and reviews." },
  mock: { label: "scraped · heuristic", cls: "bg-indigo-50 text-indigo-600 border border-indigo-200", title: "Real pages and review snippets; no Gemini key, so text fields are the earlier profile." },
  gemini: { label: "scraped · Gemini", cls: "bg-emerald-50 text-emerald-600 border border-emerald-200", title: "Analyzed by Gemini from scraped pages and review snippets." },
  pending: { label: "not analyzed", cls: "bg-slate-100 text-slate-600", title: "Added by you; run Refresh." },
};
const ago = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : "never");
const input = "w-full rounded border px-2 py-1.5 text-sm";

function Pill({ cls, children, title }: { cls: string; children: React.ReactNode; title?: string }) {
  return <span title={title} className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>{children}</span>;
}

function ScoreBar({ score }: { score: number | null }) {
  if (score == null) return <span className="text-xs text-slate-400">–</span>;
  const color = score >= 80 ? "#17794F" : score >= 60 ? "#C98A04" : "#6F695F";
  return (
    <div className="flex items-center gap-2" title="How poorly this competitor serves lean 1-4 person teams at traditional US service enterprises (higher = more whitespace for Sortment)">
      <div className="h-1.5 w-16 rounded bg-slate-100"><div className="h-1.5 rounded" style={{ width: `${score}%`, background: color }} /></div>
      <span className="text-xs font-semibold tabular-nums" style={{ color }}>{score}</span>
    </div>
  );
}

const WS_CARDS: { key: keyof Pick<Whitespace, "underservedSegments" | "unmetProductGaps" | "pricingModelGaps" | "recommendedGtmWedges">; kicker: string; color: string }[] = [
  { key: "underservedSegments", kicker: "Underserved segment", color: "border-l-indigo-500" },
  { key: "unmetProductGaps", kicker: "Unmet product gap", color: "border-l-violet-500" },
  { key: "pricingModelGaps", kicker: "Pricing model gap", color: "border-l-amber-500" },
  { key: "recommendedGtmWedges", kicker: "Recommended GTM wedge", color: "border-l-emerald-500" },
];

function WhitespaceCard({ kicker, color, items }: { kicker: string; color: string; items: Item[] }) {
  const [open, setOpen] = useState(false);
  const [top, ...rest] = items;
  return (
    <div className={`rounded-2xl border border-l-4 bg-white p-4 ${color}`}>
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{kicker}</div>
      {top ? (
        <>
          <div className="mt-1 text-sm font-semibold leading-snug">{top.title}</div>
          <p className="mt-1 text-xs text-slate-600">{top.detail}</p>
          {top.evidence_competitors.length > 0 && <p className="mt-1.5 text-[11px] text-slate-400">Gap seen in: {top.evidence_competitors.join(", ")}</p>}
          {rest.length > 0 && (
            <>
              <button onClick={() => setOpen(!open)} className="mt-2 text-xs text-cobalt underline">{open ? "hide" : `+${rest.length} more`}</button>
              {open && rest.map((r) => (
                <div key={r.title} className="mt-2 border-t pt-2">
                  <div className="text-xs font-semibold">{r.title}</div>
                  <p className="text-xs text-slate-600">{r.detail}</p>
                </div>
              ))}
            </>
          )}
        </>
      ) : <p className="mt-1 text-xs text-slate-400">Nothing synthesized yet.</p>}
    </div>
  );
}

interface SectorRow { nicheKey: string; status: string; total: number; done: number; companyCount: number; goodFitCount: number }

export default function CompetitorTab({ setToast, onFilterVertical, onOpenSector }: { setToast: (t: { msg: string; err?: boolean }) => void; onFilterVertical?: (label: string, keys: string[]) => void; onOpenSector?: (key: string) => void }) {
  // Industry searches (on demand): which industries have been searched, and the dialog to start one.
  const [sectorInfo, setSectorInfo] = useState<{ searches: SectorRow[]; baseline: Criteria; serper: boolean; maxPerSearch: number } | null>(null);
  const [findDialog, setFindDialog] = useState<{ key: string; label: string } | null>(null);
  const loadSectors = useCallback(async () => {
    const r = await fetch("/api/sectors", { cache: "no-store" });
    if (r.ok) setSectorInfo(await r.json());
  }, []);
  useEffect(() => { loadSectors(); }, [loadSectors]);
  const sectorMap: Record<string, SectorStatus> = Object.fromEntries((sectorInfo?.searches ?? []).map((s) => [s.nicheKey, s]));

  const [data, setData] = useState<Data | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ name: "", domain: "", category: "smb_email_crm", notes: "", analyze: true });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/competitors", { cache: "no-store" });
    setData(await r.json());
  }, []);
  const running = data?.run?.status === "running";
  useEffect(() => {
    load();
    const t = setInterval(load, running ? 2500 : 20000);
    return () => clearInterval(t);
  }, [load, running]);

  // On-load stale check: if Auto-Sync is on and anything is past its 5-day window, start a non-blocking background sync once.
  const staleChecked = useRef(false);
  useEffect(() => {
    if (!data || staleChecked.current) return;
    staleChecked.current = true;
    if (data.sync.autoSyncEnabled && data.sync.dueCount > 0 && data.run?.status !== "running") {
      fetch("/api/competitors/analyze", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ due: true, auto: true }) })
        .then(() => load()).catch(() => {});
    }
  }, [data, load]);

  const [sectorFilter, setSectorFilter] = useState("all");
  async function toggleAuto() {
    if (!data) return;
    await fetch("/api/competitors/settings", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ autoSyncEnabled: !data.sync.autoSyncEnabled }) });
    await load();
  }
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const isDueNow = (c: { lastAnalyzedAt: string | null }) => !c.lastAnalyzedAt || Date.now() - new Date(c.lastAnalyzedAt).getTime() >= (data?.sync.intervalDays ?? 5) * 86_400_000;

  /**
   * Analyze competitors ONE AT A TIME, each as its own short background job, then build the market summary. A single job for all ten is cut
   * off by the host's time limit (about 5 minutes), so a long list is walked through here instead. Keep this page open until it finishes.
   */
  async function runSequential(list: { id: string; name: string }[], label: string) {
    if (!list.length) { setToast({ msg: "Nothing to analyze." }); return; }
    setBusy(true);
    let done = 0, failed = 0;
    try {
      for (const [i, c] of list.entries()) {
        setToast({ msg: `${label}: ${i + 1} of ${list.length}, ${c.name}… (keep this page open)` });
        let started = false;
        for (let attempt = 0; attempt < 2 && !started; attempt++) {
          const r = await fetch("/api/competitors/analyze", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids: [c.id] }) });
          if (r.ok) started = true;
          else if (r.status === 409) { for (let t = 0; t < 100; t++) { await sleep(3000); const x = await (await fetch("/api/competitors", { cache: "no-store" })).json(); if (x.run?.status !== "running") break; } }
          else break;
        }
        if (!started) { failed++; continue; }
        for (let t = 0; t < 100; t++) {
          await sleep(3000);
          const x = await (await fetch("/api/competitors", { cache: "no-store" })).json();
          if (x.run?.status !== "running") { if (x.run?.status === "completed") done++; else failed++; break; }
        }
        await load();
      }
      setToast({ msg: "Combining what we learned into the market gaps…" });
      const w = await fetch("/api/competitors/whitespace", { method: "POST" });
      const wd = await w.json().catch(() => ({}));
      setToast({ msg: `Analyzed ${done} of ${list.length}${failed ? ` (${failed} failed, you can re-scrape those)` : ""}. ${w.ok ? (wd.skipped ?? "Market gaps updated.") : "Market gaps could not be updated."}`, err: failed > 0 && done === 0 });
    } finally {
      setBusy(false);
      await load();
    }
  }
  function syncDueNow() {
    const due = (data?.competitors ?? []).filter(isDueNow);
    return runSequential(due, "Refreshing");
  }

  async function post(url: string, body?: unknown, okMsg?: string) {
    setBusy(true);
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setToast({ msg: d.error ?? `Failed (${r.status})`, err: true }); return null; }
    if (okMsg) setToast({ msg: okMsg });
    await load();
    return d;
  }
  // Everything not analyzed in the last 5 days; if all are fresh, re-run all of them.
  const runAll = () => {
    const all = data?.competitors ?? [];
    const due = all.filter(isDueNow);
    return runSequential(due.length ? due : all, due.length ? "Analyzing" : "Re-analyzing");
  };
  const rescrape = (id: string) => post("/api/competitors/analyze", { ids: [id] }, "Re-scrape started");
  async function resynth() {
    const d = await post("/api/competitors/whitespace");
    if (d) setToast({ msg: d.skipped ?? "Gaps re-checked from the current profiles" });
  }
  async function add() {
    const d = await post("/api/competitors", form, form.analyze ? "Competitor added and queued for analysis" : "Competitor added");
    if (d) { setShowAdd(false); setForm({ name: "", domain: "", category: "smb_email_crm", notes: "", analyze: true }); }
  }
  async function remove(id: string) {
    if (!window.confirm("Remove this competitor and its scraped evidence?")) return;
    await fetch(`/api/competitors?id=${id}`, { method: "DELETE" });
    setOpenId(null);
    await load();
  }

  if (!data) return <div className="p-8 text-sm text-slate-500">Loading competitors…</div>;
  const open = data.competitors.find((c) => c.id === openId) ?? null;
  const ws = data.whitespace;
  const run = data.run;

  return (
    <div className="min-h-0 flex-1 overflow-auto bg-slate-50 p-4">
      <div className="mx-auto max-w-7xl space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="mr-2">
            <h2 className="text-3xl">Competitors</h2>
            <p className="mt-1 text-[15px] text-slate-600">Who else sells to these firms, what they are good and bad at, and where Sortment has an opening.</p>
          </div>
          <Pill cls={data.gemini ? "bg-emerald-50 text-emerald-600 border border-emerald-200" : "bg-amber-50 text-amber-600 border border-amber-200"} title={data.gemini ? "" : "Add GEMINI_API_KEY for AI synthesis"}>{data.gemini ? "Gemini analysis" : "Gemini: off (heuristic mode)"}</Pill>
          <div className="ml-auto flex gap-2">
            <button onClick={() => setShowAdd(true)} className="rounded-md border bg-white shadow-xs px-3 py-1.5 text-sm hover:bg-slate-50">+ Add Competitor</button>
            <button onClick={runAll} disabled={busy || running} className="rounded-md bg-ink px-3 py-1.5 text-sm text-white hover:bg-slate-700 disabled:opacity-50">{running ? "Refreshing…" : "Refresh all competitors"}</button>
          </div>
        </div>

        {run && (running || run.errors.length > 0) && (
          <div className={`rounded-lg border p-3 text-sm ${running ? "border-blue-200 bg-indigo-50" : "border-amber-200 bg-amber-50"}`}>
            {running ? (
              <>
                <div className="flex justify-between gap-3"><span className="min-w-0 break-words"><b>Analyzing:</b> {run.currentName ?? "starting…"}</span><span className="tabular-nums">{run.done}/{run.total}</span></div>
                <div className="mt-2 h-1.5 rounded bg-blue-100"><div className="h-1.5 rounded bg-blue-600 transition-all" style={{ width: `${(run.done / Math.max(1, run.total)) * 100}%` }} /></div>
              </>
            ) : (
              <><b>Last run finished with {run.errors.length} issue(s):</b><ul className="mt-1 list-disc pl-5 text-xs">{run.errors.map((e) => <li key={e}>{e}</li>)}</ul></>
            )}
          </div>
        )}

        {/* Auto-sync status */}
        <div className="card flex flex-wrap items-center gap-x-6 gap-y-2 p-3 text-sm">
          <span className="pill pill-brand" title="Competitors not analyzed in the last 5 days are refreshed automatically: website, new reviews, then whitespace.">Auto-refresh every {data.sync.intervalDays} days</span>
          <button onClick={toggleAuto} role="switch" aria-checked={data.sync.autoSyncEnabled} className="flex items-center gap-2 text-xs font-medium text-slate-600">
            <span className={`relative inline-block h-5 w-9 rounded-full transition-colors ${data.sync.autoSyncEnabled ? "bg-ink" : "bg-slate-300"}`}>
              <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${data.sync.autoSyncEnabled ? "left-[18px]" : "left-0.5"}`} />
            </span>
            {data.sync.autoSyncEnabled ? "On" : "Off"}
          </button>
          <div className="text-xs text-meta">Last refreshed <b className="ml-1 text-ink">{ago(data.sync.lastFullSyncAt)}</b></div>
          <div className="text-xs text-meta">
            Next refresh{" "}
            <b className="ml-1 text-ink">
              {data.sync.dueCount > 0 ? `Overdue (${data.sync.dueCount} competitor${data.sync.dueCount === 1 ? "" : "s"})` : data.sync.nextSyncAt ? `${until(data.sync.nextSyncAt)} · ${new Date(data.sync.nextSyncAt).toLocaleDateString()}` : "–"}
            </b>
          </div>
          <button onClick={syncDueNow} disabled={busy || running || data.sync.dueCount === 0} className="btn-secondary ml-auto px-3 py-1.5 text-sm" title={data.sync.dueCount === 0 ? "Nothing is past the 5-day window" : "Refresh every competitor that is due, even if Auto-Sync is off"}>
            {running ? "Syncing…" : `Refresh overdue ones${data.sync.dueCount ? ` (${data.sync.dueCount})` : ""}`}
          </button>
        </div>

        {/* 1. Gaps in the market */}
        <section>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold">Gaps in the market</h3>
            {ws && <Pill cls={ws.source === "gemini" ? "bg-emerald-50 text-emerald-600 border border-emerald-200" : "bg-amber-50 text-amber-600 border border-amber-200"} title={ws.source === "gemini" ? "" : "Starter synthesis from your brief. Run the Top 10 analysis with a Gemini key to ground it."}>{ws.source === "gemini" ? `Gemini synthesis · ${ago(ws.synthesizedAt)}` : "starter · unverified"}</Pill>}
            <button onClick={resynth} disabled={busy || running} className="ml-auto text-xs text-cobalt underline disabled:opacity-50">Re-synthesize</button>
          </div>
          {ws?.summary && <p className="mb-2 text-xs text-slate-500">{ws.summary}</p>}
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {WS_CARDS.map((c) => <WhitespaceCard key={c.key} kicker={c.kicker} color={c.color} items={ws?.[c.key] ?? []} />)}
          </div>
        </section>

        {/* 2. Matrix */}
        <section className="rounded-2xl border bg-white shadow-xs">
          <div className="flex flex-wrap items-center gap-2 border-b p-3">
            <span className="text-sm font-semibold">Competitor matrix <span className="font-normal text-slate-400">· {data.competitors.filter((c) => inGroup(c.sectorsServed, sectorFilter)).length} of {data.competitors.length} shown · click a row for the battlecard</span></span>
            <label className="ml-auto flex items-center gap-2 text-xs text-meta">Sector
              <select value={sectorFilter} onChange={(e) => setSectorFilter(e.target.value)} className="rounded-md border bg-white px-2 py-1 text-sm text-slate-700">
                {SECTOR_FILTERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr><th className="px-3 py-2">Competitor</th><th className="hidden xl:table-cell">Sectors served</th><th>Category</th><th>Pricing floor / model</th><th>Top strength</th><th>Core weakness (reviews)</th><th>Opening for Sortment</th><th className="pr-3 text-right"> </th></tr>
              </thead>
              <tbody>
                {data.competitors.filter((c) => inGroup(c.sectorsServed, sectorFilter)).map((c) => {
                  const badge = SOURCE_BADGE[c.analysisSource] ?? SOURCE_BADGE.pending;
                  return (
                    <tr key={c.id} onClick={() => setOpenId(c.id)} className="cursor-pointer border-t align-top hover:bg-slate-50">
                      <td className="px-3 py-2"><div className="flex items-start gap-2.5"><CompanyAvatar name={c.name} domain={c.domain} size={30} /><div className="min-w-0">
                        <div className="font-medium">{c.name}</div>
                        <div className="text-xs text-slate-500">{c.domain}</div>
                        <SectorPills tags={c.sectorsServed} className="mt-1.5 xl:hidden" />
                        <div className="mt-1.5 flex items-center gap-1.5"><Pill cls={badge.cls} title={badge.title}>{c.status === "scraping" ? "scraping…" : badge.label}</Pill>{c.due && c.status !== "scraping" && <span className="pill pill-warn text-[11px]" title="Past the 5-day refresh window">sync due</span>}</div>
                      </div></div></td>
                      <td className="hidden min-w-[260px] max-w-[320px] pr-3 xl:table-cell"><SectorPills tags={c.sectorsServed} /></td>
                      <td className="pr-2"><Pill cls={CAT_COLOR[c.category] ?? "bg-slate-100 text-slate-700"}>{data.categories[c.category] ?? c.category}</Pill></td>
                      <td className="max-w-[220px] pr-3 text-xs text-slate-600">{c.pricingModelSummary ?? "–"}</td>
                      <td className="max-w-[200px] pr-3 text-xs text-slate-600">{c.strongPoints[0] ?? "–"}</td>
                      <td className="max-w-[220px] pr-3 text-xs text-slate-600">{c.weakPoints[0] ?? "–"}</td>
                      <td><ScoreBar score={c.whitespaceScore} /></td>
                      <td className="pr-3 text-right"><button onClick={(e) => { e.stopPropagation(); rescrape(c.id); }} disabled={busy || running} className="rounded-md border px-2 py-1 text-xs hover:bg-slate-50 disabled:opacity-40">Refresh</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* 3. Where Sortment can enter */}
        <OpportunityMap competitors={data.competitors} onFilterVertical={onFilterVertical} searches={sectorMap} onFindSector={(key, label) => setFindDialog({ key, label })} onOpenSector={(key) => onOpenSector?.(key)} />
      </div>

      {/* Battlecard drawer */}
      {open && (
        <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/40" onMouseDown={(e) => e.target === e.currentTarget && setOpenId(null)}>
          <aside className="h-full w-full max-w-xl overflow-auto bg-white shadow-2xl">
            <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b bg-white px-5 py-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <CompanyAvatar name={open.name} domain={open.domain} size={34} />
                  <h3 className="text-lg font-semibold">{open.name}</h3>
                  <Pill cls={CAT_COLOR[open.category] ?? "bg-slate-100"}>{data.categories[open.category] ?? open.category}</Pill>
                  <Pill cls={(SOURCE_BADGE[open.analysisSource] ?? SOURCE_BADGE.pending).cls} title={(SOURCE_BADGE[open.analysisSource] ?? SOURCE_BADGE.pending).title}>{(SOURCE_BADGE[open.analysisSource] ?? SOURCE_BADGE.pending).label}</Pill>
                </div>
                <a href={`https://${open.domain}`} target="_blank" rel="noreferrer" className="text-xs text-cobalt hover:underline">{open.domain}</a>
                <div className="mt-2"><div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-meta">Sectors served</div><SectorPills tags={open.sectorsServed} /></div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-slate-500">
                  <span>Last synced <b className="text-slate-700">{ago(open.lastAnalyzedAt)}</b></span>
                  <span>Next auto-sync (5-day cycle) <b className="text-slate-700">{open.due ? "due now" : open.nextSyncAt ? `${new Date(open.nextSyncAt).toLocaleDateString()} (${until(open.nextSyncAt)})` : "–"}</b></span>
                  <span>{open.pagesCount} pages · {open.reviewCount} review snippets</span>
                </div>
              </div>
              <button onClick={() => setOpenId(null)} className="text-slate-400 hover:text-slate-700" aria-label="Close">✕</button>
            </div>

            <div className="space-y-5 p-5 text-sm">
              {open.status === "failed" && open.lastError && <div className="rounded bg-rose-50 p-2 text-xs text-rose-800">Last scrape failed: {open.lastError}</div>}
              {open.analysisSource === "starter" && <div className="rounded bg-amber-50 p-2 text-xs text-amber-900">This profile is a starter hypothesis from your brief. Click Refresh to ground it in real pages and review snippets.</div>}

              <div className="rounded-lg border-2 border-emerald-300 bg-emerald-50 p-3">
                <div className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Sortment&apos;s winning wedge</div>
                <p className="mt-1 text-sm text-emerald-950">{open.sortmentWedge ?? "–"}</p>
                <div className="mt-2 flex items-center gap-3 text-xs text-emerald-900">Opening for Sortment <ScoreBar score={open.whitespaceScore} /></div>
                {open.whitespaceRationale && <p className="mt-1 text-xs text-emerald-900">{open.whitespaceRationale}</p>}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Target ICP</div><p className="text-xs text-slate-700">{open.targetIcpSummary ?? "–"}</p></div>
                <div><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Pricing</div><p className="text-xs text-slate-700">{open.pricingModelSummary ?? "–"}</p></div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border p-3"><div className="mb-1 text-xs font-semibold uppercase text-emerald-700">Strong points</div>
                  <ul className="list-disc space-y-1 pl-4 text-xs text-slate-700">{open.strongPoints.map((p) => <li key={p}>{p}</li>)}</ul></div>
                <div className="rounded-lg border p-3"><div className="mb-1 text-xs font-semibold uppercase text-rose-700">Weak points</div>
                  <ul className="list-disc space-y-1 pl-4 text-xs text-slate-700">{open.weakPoints.map((p) => <li key={p}>{p}</li>)}</ul></div>
              </div>

              <div>
                <div className="mb-1 text-xs font-semibold uppercase text-slate-500">Review friction quotes</div>
                {open.reviewQuotes.length ? (
                  <div className="space-y-2">{open.reviewQuotes.map((q, i) => (
                    <blockquote key={i} className="rounded border-l-4 border-rose-300 bg-slate-50 p-2 text-xs text-slate-700">
                      “{q.quote}”
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        {q.new_in_sync && <span className="pill pill-brand" title={`Found in the latest sync${q.added_at ? ` (${new Date(q.added_at).toLocaleDateString()})` : ""}`}>New</span>}
                        <Pill cls="bg-rose-50 text-rose-600 border border-rose-200">{THEME_LABEL[q.theme] ?? q.theme}</Pill>
                        <a href={q.source_url} target="_blank" rel="noreferrer" className="text-cobalt hover:underline">{q.source}</a>
                      </div>
                    </blockquote>
                  ))}</div>
                ) : <p className="text-xs text-slate-500">No review quotes retrieved yet. Quotes are only ever copied from scraped G2, Capterra and Reddit snippets, never invented.</p>}
              </div>

              <div>
                <div className="mb-1 text-xs font-semibold uppercase text-slate-500">Case studies</div>
                {open.caseStudies.length ? (
                  <table className="w-full text-left text-xs"><thead className="text-slate-500"><tr><th className="py-1">Client</th><th>Vertical</th><th>Claimed outcome</th></tr></thead>
                    <tbody>{open.caseStudies.map((c, i) => (
                      <tr key={i} className="border-t align-top"><td className="py-1 pr-2 font-medium"><a href={c.source_url} target="_blank" rel="noreferrer" className="text-cobalt hover:underline">{c.client_name}</a></td><td className="pr-2">{c.vertical}</td><td>{c.claimed_outcome}</td></tr>
                    ))}</tbody></table>
                ) : <p className="text-xs text-slate-500">None extracted yet. Case studies are only taken from the competitor&apos;s own customer pages.</p>}
              </div>

              {open.sources.length > 0 && (
                <details className="text-xs">
                  <summary className="cursor-pointer font-semibold uppercase text-slate-500">Evidence sources ({open.sources.length})</summary>
                  <ul className="mt-2 space-y-1">{open.sources.map((s) => (
                    <li key={s.id} className="flex gap-2"><Pill cls="bg-slate-100 text-slate-600">{s.kind}</Pill><a href={s.url} target="_blank" rel="noreferrer" className="break-all text-cobalt hover:underline">{s.url}</a></li>
                  ))}</ul>
                </details>
              )}

              <div className="flex gap-2 border-t pt-3">
                <button onClick={() => rescrape(open.id)} disabled={busy || running} className="rounded-md bg-ink px-3 py-1.5 text-sm text-white hover:bg-slate-700 disabled:opacity-50">Refresh</button>
                {!open.isSeed && <button onClick={() => remove(open.id)} className="rounded-md border border-rose-300 px-3 py-1.5 text-sm text-rose-700 hover:bg-rose-50">Remove</button>}
              </div>
            </div>
          </aside>
        </div>
      )}

      {findDialog && sectorInfo && (
        <SectorDialog mode="start" label={findDialog.label.replace(/ \(.*\)/, "")} nicheKey={findDialog.key} baseline={sectorInfo.baseline} serper={sectorInfo.serper} maxPerSearch={sectorInfo.maxPerSearch}
          onClose={() => setFindDialog(null)} setToast={setToast}
          onDone={() => { const k = findDialog.key; setFindDialog(null); loadSectors(); onOpenSector?.(k); }} />
      )}

      {/* Add competitor */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/50 p-4" onMouseDown={(e) => e.target === e.currentTarget && setShowAdd(false)}>
          <div className="mt-16 w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <h3 className="mb-3 text-base font-semibold">Add competitor</h3>
            <div className="space-y-3">
              <label className="block text-sm">Name *<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={`${input} mt-1`} /></label>
              <label className="block text-sm">Domain *<input value={form.domain} onChange={(e) => setForm({ ...form, domain: e.target.value })} placeholder="acme.com" className={`${input} mt-1`} /></label>
              <label className="block text-sm">Category
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={`${input} mt-1`}>
                  {Object.entries(data.categories).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </label>
              <label className="block text-sm">Notes <span className="text-xs text-slate-500">(optional hint, treated as unverified)</span>
                <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={2} className={`${input} mt-1`} /></label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.analyze} onChange={(e) => setForm({ ...form, analyze: e.target.checked })} /> Scrape and analyze now</label>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setShowAdd(false)} className="rounded-md border px-3 py-1.5 text-sm hover:bg-slate-50">Cancel</button>
              <button onClick={add} disabled={busy || !form.name.trim() || !form.domain.trim()} className="rounded-md bg-ink px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-40">Add</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
