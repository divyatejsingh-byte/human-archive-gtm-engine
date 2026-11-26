"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import ConfigTab from "./ConfigTab";
import EventsTab from "./EventsTab";
import PartnersTab from "./PartnersTab";
import { DEFAULT_VIEW, IcpContext, inHeadcount, inRevenue, money, type IcpView } from "./icp-context";
import AddCompanyModal from "./AddCompanyModal";
import CompetitorTab from "./CompetitorTab";
import SectorPage from "./SectorPage";
import Landing from "./Landing";
import { LogoMark, Wordmark } from "./Brand";
import { DwBadge, fmtRevenue, verifLabel } from "./Badges";
import { CompanyAvatar, EmptyArt, FitChecklist, FitGauge } from "./Visuals";
import Dashboard, { StageBadge } from "./Dashboard";
import StageControls, { MarkAction, OnMark } from "./StageControls";

interface Breakdown { metrics: { id: string; name: string; points: number; max: number; reason: string }[]; disqualifiers: { rule: string; reason: string }[]; threshold: number }
interface QueueStatus {
  date: string; dailyLimit: number; counts: Record<string, number>;
  job: null | { claimed: number; processed: number; failed: number; status: string };
  hunter: { credits: number; liveCalls: number; mockCalls: number; limit: number };
  serper?: { calls: number; credits: number };
}
export interface Funnel {
  stages: { key: string; reached: number; current: number; delta7: number }[];
  rates: { scrapedToQualified: number | null; qualifiedToContacted: number | null; contactedToConverted: number | null };
  dealValue: number;
  byVertical: { key: string; label: string; counts: number[] }[];
  bySource: { key: string; label: string; counts: number[] }[];
}
export interface Company {
  id: string; name: string; domain: string; vertical: string | null; estimatedLocations: number | null;
  headcountBand: string | null; marketingTeamSize: string | null; detectedTools: string[]; newsHook: string | null;
  icpScore: number | null; shortlistStatus: string | null; rationale: string | null; rejected: boolean;
  scoreBreakdown: Breakdown | null; painSignals: string[]; hunterEnrichedAt: string | null;
  analyzedAt: string | null;
  hqCountry: string | null; employeeCount: number | null; revenueUsdM: number | null; revenueBasis: string | null;
  grounded: Record<string, { quote: string; sources: { title: string; uri: string }[] }> | null;
  hasDataWarehouse: string | null; dataWarehouseNote: string | null;
  source: string; customContext: string | null; manuallyQualified: boolean;
  sectorKey: string | null;
  stage: string; conversionNote: string | null; estimatedDealValue: number | null; contactedAt: string | null; convertedAt: string | null;
  snapshots: { id: string; url: string; kind: string; scrapedAt: string; locationCount: number | null; openRoles: number | null; excerpt: string }[];
  contacts: { id: string; name: string; role: string | null; email: string; verificationStatus: string; confidence: number | null; source: string; isPrimary: boolean }[];
  draft: null | {
    subject: string; body: string; industryAngle: string | null; competitorUsed: string | null; clientHook: string | null; evidenceUrls: string[];
    source: string; humanVerified: boolean; queued: boolean; sentAt: string | null; sendMode: string | null;
  };
}
type Filter = "All" | "Good fit" | "Has contact" | "Needs review" | "Approved" | "Sent";
const FILTERS: Filter[] = ["All", "Good fit", "Has contact", "Needs review", "Approved", "Sent"];
type Tab = "overview" | "dashboard" | "workbench" | "competitors" | "events" | "partners" | "config" | "sector";
const TABS: readonly (readonly [Tab, string])[] = [
  ["overview", "Home"], ["dashboard", "Pipeline"], ["workbench", "Review & Send"], ["competitors", "Competitors"], ["events", "Events Calendar"], ["partners", "Channel Partners"], ["config", "ICP & Matrix Config"],
];
const isQuarantined =(s?: string | null) => !s || s === "invalid" || s === "unknown";

const matches = (c: Company, f: Filter) => {
  switch (f) {
    case "Good fit": return c.shortlistStatus === "shortlisted" && !c.rejected;
    case "Has contact": return c.contacts.length > 0 && !c.rejected;
    case "Needs review": return !!c.draft && !c.draft.humanVerified && !c.draft.sentAt && !c.rejected;
    case "Approved": return !!c.draft?.humanVerified && !c.draft.sentAt;
    case "Sent": return !!c.draft?.sentAt;
    default: return true;
  }
};
const primary = (c: Company) => c.contacts.find((k) => k.isPrimary) ?? c.contacts[0];
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

function Badge({ children, tone }: { children: React.ReactNode; tone: "green" | "amber" | "red" | "gray" | "blue" | "purple" }) {
  const t = { green: "bg-emerald-50 text-emerald-600 border border-emerald-200", amber: "bg-amber-50 text-amber-600 border border-amber-200", red: "bg-rose-50 text-rose-600 border border-rose-200", gray: "bg-slate-100 text-slate-600", blue: "bg-indigo-50 text-indigo-600 border border-indigo-200", purple: "bg-indigo-50 text-indigo-600 border border-indigo-200" }[tone];
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${t}`}>{children}</span>;
}
const scoreTone = (s: number | null) => (s == null ? "gray" : s >= 70 ? "green" : s >= 50 ? "amber" : "red");
const verifTone = (v: string) => (v === "valid" ? "green" : v === "accept_all" ? "amber" : v === "invalid" ? "red" : "gray");

function GroundedBadge({ g }: { g: { quote: string; sources: { title: string; uri: string }[] } }) {
  const names = [...new Set(g.sources.map((s) => s.title).filter(Boolean))].slice(0, 3).join(", ");
  return (
    <a href={g.sources[0]?.uri} target="_blank" rel="noreferrer" title={`Found by Google Search, not stated on the company website.
"${g.quote}"
Sources: ${names || "see link"}`} className="ml-1 inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 no-underline">Google-grounded</a>
  );
}

export default function Home() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [status, setStatus] = useState<{ gemini: string; hunter: string; resend: string; strict?: boolean } | null>(null);
  const [filter, setFilter] = useState<Filter>("All");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);

  const [me, setMe] = useState<string | null>(null);
  async function signOut() {
    try { await fetch("/api/auth/logout", { method: "POST" }); } finally { window.location.href = "/login"; }
  }
  // The saved ICP, refreshed after every save, so no screen shows a stale number.
  const [icp, setIcp] = useState<IcpView>(DEFAULT_VIEW);
  const loadIcp = useCallback(async () => {
    try {
      const r = await fetch("/api/icp-config", { cache: "no-store" });
      if (!r.ok) return;
      const { config } = await r.json();
      setIcp({ criteria: config.criteria, scoringCriteria: (config.qualification_metrics as unknown[]).length, threshold: config.pass_threshold, industries: (config.target_verticals as { key: string; label: string; industry_context_prompt?: string }[]).filter((v) => v.key !== "other").map((v) => ({ key: v.key, label: v.label, blurb: (v.industry_context_prompt ?? "").split(/(?<=[.!?])s/)[0] ?? "" })) });
    } catch { /* keep the previous values */ }
  }, []);
  useEffect(() => { loadIcp(); }, [loadIcp]);
  const [tab, setTab] = useState<Tab>("overview");
  const [sectorKey, setSectorKey] = useState<string | null>(null);
  const [sectorMeta, setSectorMeta] = useState<{ baseline: { min_revenue_usd_m: number; min_employees: number; country: string }; serper: boolean; maxPerSearch: number } | null>(null);
  const [verticalFilter, setVerticalFilter] = useState<{ label: string; keys: string[] } | null>(null);
  const [funnel, setFunnel] = useState<Funnel | null>(null);
  const [stageFilter, setStageFilter] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [queue, setQueue] = useState<QueueStatus | null>(null);

  const load = useCallback(async () => {
    const [r, q, f] = await Promise.all([fetch("/api/companies", { cache: "no-store" }), fetch("/api/queue", { cache: "no-store" }), fetch("/api/funnel", { cache: "no-store" })]);
    if (r.status === 401) { window.location.href = "/login"; return; }
    setCompanies((await r.json()).companies);
    setQueue(await q.json());
    setFunnel(await f.json());
  }, []);
  useEffect(() => {
    load();
    fetch("/api/status").then((r) => r.json()).then(setStatus);
    fetch("/api/auth/me").then((r) => (r.ok ? r.json() : null)).then((j) => j && setMe(j.email)).catch(() => {});
    // Real-time-ish: refresh every 10s while the tab is visible.
    const t = setInterval(() => { if (document.visibilityState === "visible") load().catch(() => {}); }, 10000);
    return () => clearInterval(t);
  }, [load]);

  const selected = companies.find((c) => c.id === selectedId) ?? null;
  const draftSubject = selected?.draft?.subject, draftBody = selected?.draft?.body;
  useEffect(() => {
    setSubject(draftSubject ?? "");
    setBody(draftBody ?? "");
  }, [selectedId, draftSubject, draftBody]);

  const scoped = useMemo(() => (verticalFilter ? companies.filter((c) => c.vertical && verticalFilter.keys.includes(c.vertical)) : companies), [companies, verticalFilter]);
  const rows = useMemo(() => scoped.filter((c) => matches(c, filter)), [scoped, filter]);
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f, scoped.filter((c) => matches(c, f)).length])), [scoped]);

  async function call(label: string, url: string, init?: RequestInit): Promise<{ ok: boolean; data: any }> {
    setBusy(label);
    try {
      const r = await fetch(url, init);
      const data = await r.json().catch(() => ({}));
      if (!r.ok) setToast({ msg: data.error || `Failed (${r.status})`, err: true });
      return { ok: r.ok, data };
    } catch (e) {
      setToast({ msg: (e as Error).message, err: true });
      return { ok: false, data: {} };
    } finally {
      setBusy(null);
    }
  }
  const post = (label: string, url: string, payload: unknown) =>
    call(label, url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });

  async function seed() {
    const r = await post("seed", "/api/seed", {});
    if (r.ok) { setToast({ msg: `Seeded ${r.data.seeded} sample companies (scraped, not yet analyzed)` }); await load(); }
  }
  async function runPipeline(ids?: string[]) {
    const r = await post("pipeline", "/api/pipeline", { companyIds: ids });
    if (r.ok) {
      const logs = (r.data.results as { log: string[] }[]).flatMap((x) => x.log).length;
      setToast({ msg: `Pipeline finished (${logs} steps)` });
      await load();
    }
  }
  async function addToQueue() {
    const txt = window.prompt("Domains to queue (comma, space or newline separated). Duplicates and already-processed domains are skipped:");
    if (!txt) return;
    const r = await post("enqueue", "/api/queue", { domains: txt });
    if (r.ok) { setToast({ msg: `Queued ${r.data.added.length}; skipped ${r.data.skipped.length} (${r.data.skipped.map((s: { reason: string }) => s.reason).join(", ") || "none"})` }); await load(); }
  }
  // One small step (a couple of sites) that always finishes quickly: press again until nothing is waiting.
  async function stepBatch() {
    const r = await call("step", "/api/cron/daily-batch?chunk=1&wait=1", { method: "POST" });
    if (r.ok) { setToast({ msg: `Step done: ${r.data.job.processed} processed so far today, ${r.data.job.failed} failed, ${r.data.queued} still waiting${r.data.hasMore ? ". Press Step again for the next ones." : "."}` }); await load(); }
  }
  async function runBatch() {
    const r = await call("batch", "/api/cron/daily-batch?full=1", { method: "POST" });
    if (r.ok) { setToast({ msg: `Batch run: ${r.data.job.processed} processed, ${r.data.job.failed} failed, ${r.data.queued} still queued` }); await load(); }
  }
  const onMark: OnMark = async (companyId, action: MarkAction, payload) => {
    const r = await post("stage", "/api/leads/stage", { companyId, action, ...payload });
    if (r.ok) {
      setToast({ msg: action === "contacted" ? "Marked as contacted (draft locked as sent manually)" : action === "converted" ? "Marked as converted. Funnel updated." : "Conversion undone" });
      await load();
    }
    return r.ok;
  };
  async function approve(action: "approve" | "queue") {
    if (!selected) return false;
    const r = await post(action, "/api/review", { companyId: selected.id, action, subject, body });
    if (r.ok) await load();
    return r.ok;
  }
  async function approveAndSend() {
    if (!selected || !(await approve("approve"))) return;
    const r = await post("send", "/api/send", { companyId: selected.id });
    if (r.ok) setToast({ msg: r.data.mode === "dry_run" ? `DRY RUN: marked sent to ${r.data.to} (no RESEND_API_KEY, nothing was emailed)` : `Sent to ${r.data.to} via Resend` });
    await load();
  }
  async function regenerate() {
    if (!selected) return;
    const fb = window.prompt("Optional feedback for the rewrite (leave blank for a fresh draft):") ?? undefined;
    const r = await post("regen", "/api/draft-email", { companyId: selected.id, feedback: fb || undefined });
    if (r.ok) { setToast({ msg: `New draft (${r.data.mode}, ${r.data.words} words). Approval reset.` }); await load(); }
  }
  async function reject() {
    if (!selected) return;
    const r = await post("reject", "/api/review", { companyId: selected.id, action: selected.rejected ? "unreject" : "reject" });
    if (r.ok) await load();
  }
  async function saveEdits() {
    if (!selected) return;
    const r = await call("save", "/api/draft-email", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ companyId: selected.id, subject, body }) });
    if (r.ok) { setToast({ msg: r.data.reapprovalRequired ? "Saved. Approval cleared; re-approve the edited text." : "Draft saved" }); await load(); }
  }

  const poc = selected ? primary(selected) : undefined;
  const sent = !!selected?.draft?.sentAt;
  const blocked = !!poc && isQuarantined(poc.verificationStatus);
  const dirty = !!selected?.draft && (subject !== selected.draft.subject || body !== selected.draft.body);

  return (
    <IcpContext.Provider value={icp}>
    <div className="flex h-screen flex-col">
      <header className="sticky top-0 z-30 border-b bg-canvas/95 backdrop-blur">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3">
          <button onClick={() => setTab("overview")} className="flex items-center gap-2" aria-label="Sortment Pulse home">
            <LogoMark size={26} />
            <Wordmark />
          </button>
          <nav className="order-last flex w-full min-w-0 flex-nowrap items-center gap-1 overflow-x-auto xl:order-none xl:w-auto xl:flex-1" aria-label="Sections">
            {TABS.map(([k, label]) => (
              <button key={k} onClick={() => setTab(k)} aria-current={tab === k || (k === "competitors" && tab === "sector") ? "page" : undefined}
                className={`shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-[15px] font-medium transition-colors ${tab === k || (k === "competitors" && tab === "sector") ? "bg-lavender text-ink" : "text-slate-600 hover:bg-sand hover:text-ink"}`}>{label}</button>
            ))}
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-2 xl:ml-0">
            <button onClick={() => setShowAdd(true)} className="btn-primary px-5 py-2 text-[15px]">+ Add a company</button>
            <button onClick={signOut} className="btn-secondary whitespace-nowrap px-4 py-2 text-[15px]" title={me ? `Signed in as ${me}` : "Sign out"}>Sign out</button>
          </div>
        </div>
      </header>

      {tab !== "overview" && (
        <div className="flex flex-wrap items-center gap-2 border-b bg-white px-5 py-2.5">
          <button onClick={() => runPipeline()} disabled={!!busy || !companies.length} className="btn-primary px-4 py-2 text-sm" title="Scores each company against who we target, finds the right contact, and drafts the email. Nothing is sent.">
            {busy === "pipeline" ? "Working…" : "Score, find contacts & write emails"}
          </button>
          <button onClick={addToQueue} disabled={!!busy} className="btn-secondary px-4 py-2 text-sm">Add websites to scan</button>
          <button onClick={runBatch} disabled={!!busy} className="btn-secondary px-4 py-2 text-sm">{busy === "batch" ? "Scanning…" : "Scan queued websites"}</button>
          <button onClick={stepBatch} disabled={!!busy} className="btn-secondary px-4 py-2 text-sm" title="Scans the next waiting website only, so it always finishes quickly. Press it again for the next one.">{busy === "step" ? "Stepping…" : "Step batch manually"}</button>
          {!status?.strict && <button onClick={seed} disabled={!!busy} className="btn-secondary px-4 py-2 text-sm">Load sample companies</button>}
          <a href="/api/export" className="btn-secondary px-4 py-2 text-sm">Download approved emails</a>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            {status?.strict && <span className="pill pill-ok" title="Real-data mode is on. Made-up contacts, template emails, fake sends and sample companies are all switched off. Every number must be backed by a quoted source.">Real-data mode</span>}
            {status?.resend !== "live" && status && (
              <span className="pill pill-warn" title={status.strict ? "No Resend key is set, so 'Approve & send' is blocked." : "No email-sending key is set, so 'Approve & send' only records the send. Nothing is actually emailed."}>{status.strict ? "Sending is off: add a Resend key" : "Practice mode: emails are not really sent"}</span>
            )}
            <details className="group relative">
              <summary className="cursor-pointer list-none rounded-full border border-slate-300 px-3 py-1.5 text-sm font-medium text-ink hover:bg-slate-100">Status<span className="text-slate-400 group-open:hidden">▾</span><span className="hidden text-slate-400 group-open:inline">▴</span></summary>
              <div className="absolute right-0 z-40 mt-2 w-80 rounded-2xl border bg-white p-4 text-sm shadow-lg">
                <div className="eyebrow mb-2">What&apos;s switched on</div>
                {status && (
                  <ul className="space-y-1.5 text-[13px] text-body">
                    <li><b>AI scoring:</b> {status.gemini === "live" ? "on" : "basic rules (add a Gemini key for AI)"}</li>
                    <li><b>Contact lookup:</b> {status.hunter === "live" ? "live (Hunter)" : status.hunter === "test" ? "test mode" : "sample contacts (add a Hunter key)"}</li>
                    <li><b>Sending email:</b> {status.resend === "live" ? "live (Resend)" : "practice mode, nothing is sent"}</li>
                  </ul>
                )}
                {queue && (
                  <>
                    <div className="eyebrow mb-2 mt-4">Today</div>
                    <ul className="space-y-1.5 text-[13px] text-body">
                      <li>Contact lookups used: <b>{queue.hunter.credits}</b>{queue.hunter.limit ? ` of ${queue.hunter.limit}` : ""}{queue.hunter.mockCalls > 0 ? ` (+${queue.hunter.mockCalls} sample)` : ""}</li>
                      {!!queue.serper?.calls && <li>Web searches used: <b>{queue.serper.credits}</b></li>}
                      <li>Websites scanned today: <b>{queue.job?.claimed ?? 0}</b> of {queue.dailyLimit}</li>
                      <li>Waiting to scan: <b>{queue.counts.queued}</b> · scan failed: <b>{queue.counts.failed}</b></li>
                    </ul>
                  </>
                )}
              </div>
            </details>
          </div>
        </div>
      )}

      {toast && (
        <div className={`flex items-center justify-between border-b px-4 py-1.5 text-sm ${toast.err ? "border-rose-200 bg-rose-50 text-rose-600" : "border-emerald-200 bg-emerald-50 text-emerald-600"}`}>
          <span>{toast.msg}</span>
          <button onClick={() => setToast(null)} className="ml-4 text-xs underline">dismiss</button>
        </div>
      )}

      {showAdd && (
        <AddCompanyModal
          onClose={() => setShowAdd(false)}
          onDone={async (msg, id) => {
            setShowAdd(false);
            setToast({ msg });
            await load();
            if (id) { setVerticalFilter(null); setTab("workbench"); setFilter("All"); setSelectedId(id); }
          }}
        />
      )}

      {tab === "overview" && (
        <Landing
          funnel={funnel}
          companies={companies}
          onOpenDashboard={(stage) => { setStageFilter(stage ?? null); setTab("dashboard"); }}
          onAdd={() => setShowAdd(true)}
          onEditIcp={() => setTab("config")}
          onNavigate={(t) => setTab(t)}
          onFilterVertical={(label, keys) => { setVerticalFilter({ label, keys }); setFilter("All"); setSelectedId(null); setTab("workbench"); }}
        />
      )}
      {tab === "sector" && sectorKey && sectorMeta && (
        <SectorPage nicheKey={sectorKey} baseline={sectorMeta.baseline} serper={sectorMeta.serper} maxPerSearch={sectorMeta.maxPerSearch}
          onBack={() => setTab("competitors")} onChanged={load} setToast={setToast}
          onOpenCompany={(id) => { setVerticalFilter(null); setSelectedId(id); setFilter("All"); setTab("workbench"); }} />
      )}
      {tab === "events" && <EventsTab setToast={setToast} onQueued={load} />}
      {tab === "partners" && <PartnersTab setToast={setToast} />}
      {tab === "config" && <ConfigTab onRequalified={load} onSaved={loadIcp} setToast={setToast} />}
      {tab === "competitors" && (
        <CompetitorTab setToast={setToast} onOpenSector={async (key) => { if (!sectorMeta) { const r = await fetch("/api/sectors"); if (r.ok) { const d = await r.json(); setSectorMeta({ baseline: d.baseline, serper: d.serper, maxPerSearch: d.maxPerSearch }); } } setSectorKey(key); setTab("sector"); }} onFilterVertical={(label, keys) => { setVerticalFilter({ label, keys }); setFilter("All"); setSelectedId(null); setTab("workbench"); }} />
      )}

      {tab === "dashboard" && <Dashboard onChanged={load} setToast={setToast} onEditIcp={() => setTab("config")} companies={companies} funnel={funnel} stageFilter={stageFilter} setStageFilter={setStageFilter} onOpen={(id) => { setSelectedId(id); setFilter("All"); setVerticalFilter(null); setTab("workbench"); }} onMark={onMark} />}

      <div className={`min-h-0 flex-1 ${tab === "workbench" ? "flex" : "hidden"}`}>
        {/* LEFT: pipeline */}
        <section className="flex w-[46%] min-w-[420px] flex-col border-r bg-white">
          {verticalFilter && (
            <div className="flex items-center gap-2 border-b bg-indigo-50 px-3 py-1.5 text-xs text-indigo-600">
              <span>Vertical: <b>{verticalFilter.label}</b> ({scoped.length} lead{scoped.length === 1 ? "" : "s"})</span>
              <button onClick={() => setVerticalFilter(null)} className="ml-auto underline">clear</button>
            </div>
          )}
          <div className="border-b px-4 py-3">
            <h2 className="text-xl">Review &amp; Send</h2>
            <p className="mt-0.5 text-[13px] text-slate-600">Read each email before it goes out. Nothing is sent until you approve it.</p>
          </div>
          <div className="flex flex-wrap gap-1 border-b p-2">
            {FILTERS.map((f) => (
              <button key={f} onClick={() => setFilter(f)} className={`rounded-md px-2.5 py-1 text-sm ${filter === f ? "bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200" : "text-slate-600 hover:bg-slate-100"}`}>
                {f} <span className="opacity-60">{counts[f]}</span>
              </button>
            ))}
          </div>
          <div className="flex-1 overflow-auto">
            {!companies.length ? (
              <EmptyArt title="No companies yet" hint={status?.strict ? "Add a website to scan, or search an industry on the Competitors page." : "Load the sample companies, or add a website to scan, to see how this works."} />
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-500">
                  <tr><th className="px-3 py-2">Company</th><th>Vertical</th><th>Fit</th><th>POC</th><th>Email check</th></tr>
                </thead>
                <tbody>
                  {rows.map((c) => {
                    const p = primary(c);
                    return (
                      <tr key={c.id} onClick={() => setSelectedId(c.id)} className={`cursor-pointer border-t hover:bg-slate-50 ${selectedId === c.id ? "bg-indigo-50" : ""} ${c.rejected ? "opacity-50" : ""}`}>
                        <td className="px-3 py-2"><div className="flex items-start gap-2.5"><CompanyAvatar name={c.name} domain={c.domain} size={30} /><div className="min-w-0">
                          <div className="font-medium">{c.name}{c.source === "custom_entry" && <span className="ml-1.5 align-middle"><Badge tone="purple">Custom Entry</Badge></span>}</div>
                          <div className="text-xs text-slate-500">{c.domain} · {c.stage}{c.draft?.sentAt ? " · sent" : c.draft?.humanVerified ? " · approved" : ""}{c.rejected ? " · rejected" : ""}</div>
                        </div></div></td>
                        <td className="pr-2 text-xs text-slate-600"><div>{c.vertical?.replace(/_/g, " ") ?? "—"}</div>{c.analyzedAt && <div className="mt-1"><DwBadge has={c.hasDataWarehouse} note={c.dataWarehouseNote} /></div>}</td>
                        <td>{c.icpScore == null ? <Badge tone={c.manuallyQualified ? "purple" : "gray"}>{c.manuallyQualified ? "qualified" : "new"}</Badge> : <Badge tone={scoreTone(c.icpScore)}>{c.icpScore}</Badge>}</td>
                        <td className="pr-2 text-xs">{p ? <><div>{p.name}</div><div className="text-slate-500">{p.role}</div></> : "—"}</td>
                        <td>{p ? <Badge tone={verifTone(p.verificationStatus)}>{verifLabel(p.verificationStatus)}</Badge> : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>

        {/* RIGHT: inspector */}
        <section className="min-w-0 flex-1 overflow-auto p-4">
          {!selected ? (
            <EmptyArt title="Pick a company" hint="Choose one on the left to see why it fits and to read its email before anything is sent." />
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <CompanyAvatar name={selected.name} domain={selected.domain} size={38} />
                <h2 className="text-lg font-semibold">{selected.name}</h2>
                {selected.source === "custom_entry" && <Badge tone="purple">Custom Entry</Badge>}
                {selected.manuallyQualified && <Badge tone="purple">manually qualified</Badge>}
                <a className="text-sm text-cobalt hover:underline" href={`https://${selected.domain}`} target="_blank" rel="noreferrer">{selected.domain}</a>
                {selected.icpScore != null && <Badge tone={scoreTone(selected.icpScore)}>ICP {selected.icpScore} · {selected.shortlistStatus}</Badge>}
                <StageBadge stage={selected.stage} />
                {selected.rejected && <Badge tone="red">rejected</Badge>}
                {selected.draft?.sentAt && <Badge tone="blue">{selected.draft.sendMode === "dry_run" ? "sent (dry run)" : "sent"}</Badge>}
                <StageControls lead={selected} onMark={onMark} />
                <button onClick={() => runPipeline([selected.id])} disabled={!!busy} className="ml-auto rounded-md border px-2.5 py-1 text-xs hover:bg-slate-50 disabled:opacity-50">Re-check this company</button>
              </div>

              <div className="grid gap-4 xl:grid-cols-2">
                {/* Evidence + score */}
                <div className="space-y-4">
                  <div className="rounded-2xl border bg-white p-4 shadow-xs">
                    <h3 className="text-lg">Does it match who we target?</h3>
                    <div className="mt-3 flex flex-wrap items-center gap-5">
                      <FitGauge score={selected.icpScore} threshold={selected.scoreBreakdown?.threshold ?? 70} qualified={selected.shortlistStatus == null ? undefined : selected.shortlistStatus === "shortlisted"} />
                    </div>
                    <div className="mt-3"><FitChecklist c={selected} /></div>
                  </div>
                  <div className="rounded-2xl border bg-white shadow-xs p-3">
                    <h3 className="mb-2 text-sm font-semibold">Score details</h3>
                    {selected.scoreBreakdown?.metrics ? (
                      <div className="space-y-2">
                        {selected.scoreBreakdown.metrics.map((v) => (
                          <div key={v.id}>
                            <div className="flex justify-between gap-3 text-xs"><span className="min-w-0 break-words">{v.name}</span><span className="shrink-0 font-medium">{v.points}/{v.max}</span></div>
                            <div className="h-1.5 rounded bg-slate-100"><div className="h-1.5 rounded bg-emerald-500" style={{ width: `${Math.min(100, v.max ? (v.points / v.max) * 100 : 0)}%` }} /></div>
                            <div className="mt-0.5 text-xs text-slate-500">{v.reason}</div>
                          </div>
                        ))}
                        <div className="text-xs text-slate-500">Minimum to qualify: {selected.scoreBreakdown.threshold}</div>
                        {selected.scoreBreakdown.disqualifiers.map((d) => (
                          <div key={d.rule} className="rounded bg-rose-50 p-2 text-xs text-rose-800"><b>Disqualified:</b> {d.rule}. {d.reason}</div>
                        ))}
                        {selected.rationale && <p className="border-t pt-2 text-xs text-slate-600">{selected.rationale}</p>}
                      </div>
                    ) : selected.manuallyQualified ? (
                      <p className="text-sm text-slate-600">Fast-track custom lead: qualified by you, so automated scoring was skipped.</p>
                    ) : <p className="text-sm text-slate-500">Not analyzed (or scored with an older format). Run the pipeline or re-run qualification.</p>}
                  </div>

                  {selected.customContext && (
                    <div className="rounded-lg border border-violet-200 bg-violet-50 p-3 text-sm">
                      <h3 className="mb-1 font-semibold text-violet-900">Your custom context <span className="font-normal text-violet-700">(primary hook)</span></h3>
                      <p className="whitespace-pre-wrap text-xs text-violet-950">{selected.customContext}</p>
                    </div>
                  )}

                  <div className="rounded-2xl border bg-white shadow-xs p-3 text-sm">
                    <h3 className="mb-2 font-semibold">Company facts</h3>
                    <dl className="facts-grid grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-xs">
                      <dt className="text-slate-500">Data warehouse</dt>
                      <dd><DwBadge has={selected.hasDataWarehouse} note={selected.dataWarehouseNote} long /><span className="ml-1.5 text-slate-400">highlight only, not scored</span></dd>
                      <dt className="text-slate-500">HQ</dt>
                      <dd>{selected.hqCountry ? <span className={selected.hqCountry === "US" ? "text-emerald-600" : "font-medium text-rose-600"}>{selected.hqCountry === "US" ? "United States" : selected.hqCountry}</span> : "unknown"} {selected.grounded?.hq_country && <GroundedBadge g={selected.grounded.hq_country} />}</dd>
                      <dt className="text-slate-500">Employees</dt>
                      <dd><span className={selected.employeeCount == null ? "" : inHeadcount(selected.employeeCount, icp.criteria) ? "text-emerald-600" : "font-medium text-rose-600"}>{selected.employeeCount?.toLocaleString("en-US") ?? "unknown"}</span>{selected.employeeCount != null && <span className="text-slate-400"> (ICP: {icp.criteria.max_employees > 0 ? `${icp.criteria.min_employees}-${icp.criteria.max_employees}` : `${icp.criteria.min_employees}+`})</span>} {selected.grounded?.employee_count && <GroundedBadge g={selected.grounded.employee_count} />}</dd>
                      <dt className="text-slate-500">Revenue</dt>
                      <dd>
                        <span className={selected.revenueUsdM == null ? "" : inRevenue(selected.revenueUsdM, icp.criteria) ? "text-emerald-600" : "font-medium text-rose-600"}>{fmtRevenue(selected.revenueUsdM)}</span>
                        <span className="text-slate-400">{selected.revenueUsdM == null ? " (not stated: unverified)" : selected.revenueBasis === "estimated" ? " (third-party estimate)" : " (stated)"} · ICP: {icp.criteria.max_revenue_usd_m > 0 ? `${money(icp.criteria.min_revenue_usd_m)} to ${money(icp.criteria.max_revenue_usd_m)}` : `over ${money(icp.criteria.min_revenue_usd_m)}`}</span> {selected.grounded?.revenue && <GroundedBadge g={selected.grounded.revenue} />}
                      </dd>
                      <dt className="text-slate-500">Locations</dt><dd>{selected.estimatedLocations ?? "unknown"}</dd>
                      <dt className="text-slate-500">Marketing team</dt><dd>{selected.marketingTeamSize ?? "unknown"}</dd>
                      <dt className="text-slate-500">Tools</dt><dd>{selected.detectedTools.join(", ") || "none detected"}</dd>
                      <dt className="text-slate-500">News hook</dt><dd>{selected.newsHook || "none"}</dd>
                      <dt className="text-slate-500">Pain signals</dt><dd>{selected.painSignals?.join("; ") || "none"}</dd>
                    </dl>
                  </div>

                  <div className="rounded-2xl border bg-white shadow-xs p-3">
                    <h3 className="mb-2 text-sm font-semibold">Where we found this</h3>
                    <div className="space-y-2">
                      {selected.snapshots.map((s) => (
                        <details key={s.id} className="rounded border bg-slate-50 p-2 text-xs">
                          <summary className="cursor-pointer">
                            <Badge tone="gray">{s.kind}</Badge>{" "}
                            <a className="break-all text-cobalt hover:underline" href={s.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>{s.url}</a>
                          </summary>
                          <p className="mt-1 whitespace-pre-wrap text-slate-600">{s.excerpt}</p>
                          <p className="mt-1 text-slate-400">scraped {new Date(s.scrapedAt).toLocaleString()}</p>
                        </details>
                      ))}
                      {!selected.snapshots.length && <p className="text-sm text-slate-500">No snapshots.</p>}
                    </div>
                  </div>
                </div>

                {/* Draft editor */}
                <div className="space-y-3 rounded-2xl border bg-white shadow-xs p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">Email draft {selected.draft && <span className="font-normal text-slate-400">· {selected.draft.source === "gemini" ? "written by AI" : "sample draft"}</span>}</h3>
                    {selected.draft?.humanVerified && !sent && <Badge tone="green">human verified{selected.draft.queued ? " · queued" : ""}</Badge>}
                  </div>

                  <div className="rounded bg-slate-50 p-2 text-xs">
                    {poc ? (
                      <>To: <b>{poc.name}</b>{poc.role ? `, ${poc.role}` : ""} &lt;{poc.email}&gt;{" "}
                        <Badge tone={verifTone(poc.verificationStatus)}>{verifLabel(poc.verificationStatus)}</Badge>
                        <span className="ml-1 text-slate-400">({poc.source})</span></>
                    ) : <span className="text-slate-500">No contact yet{selected.shortlistStatus === "shortlisted" ? ": run the pipeline" : " (company not shortlisted)"}.</span>}
                    {selected.contacts.length > 1 && <div className="mt-1 text-slate-500">Other candidates: {selected.contacts.filter((k) => !k.isPrimary).map((k) => `${k.name} (${k.verificationStatus})`).join(", ")}</div>}
                  </div>

                  {selected.draft ? (
                    <>
                      <input value={subject} onChange={(e) => setSubject(e.target.value)} disabled={sent} className="w-full rounded border px-2 py-1.5 text-sm font-medium disabled:bg-slate-50" placeholder="Subject" />
                      <textarea value={body} onChange={(e) => setBody(e.target.value)} disabled={sent} rows={13} className="w-full rounded border px-2 py-1.5 text-[15px] leading-relaxed disabled:bg-slate-50" />
                      <div className="flex items-center justify-between text-xs">
                        <span className={words(body) >= 120 ? "text-rose-600" : "text-slate-500"}>{words(body)} words {words(body) >= 120 && "(over 120)"}</span>
                        {dirty && !sent && <button onClick={saveEdits} disabled={!!busy} className="text-cobalt underline">Save edits</button>}
                      </div>
                      <dl className="facts-grid grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-xs">
                        <dt className="text-slate-500">Industry angle</dt><dd>{selected.draft.industryAngle}</dd>
                        {selected.draft.competitorUsed && <><dt className="text-slate-500">Competitive angle</dt><dd>Sortment wedge vs. the prospect&apos;s {selected.draft.competitorUsed} (competitor not named in the email)</dd></>}
                        <dt className="text-slate-500">Client hook</dt><dd>{selected.draft.clientHook}</dd>
                        <dt className="text-slate-500">Evidence</dt>
                        <dd className="space-y-0.5">{selected.draft.evidenceUrls.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer" className="block break-all text-cobalt hover:underline">{u}</a>)}</dd>
                      </dl>
                      {blocked && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700"><b>Held back:</b> we could not verify this email address ({verifLabel(poc?.verificationStatus)}), so &quot;Approve &amp; send&quot; is turned off to protect your sender reputation. You can still use &quot;Approve, send later&quot;.</div>}
                      <div className="flex flex-wrap gap-2 border-t pt-3">
                        <button onClick={approveAndSend} disabled={!!busy || sent || blocked || selected.rejected || !poc} className="rounded-md bg-ink px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-40">Approve &amp; send</button>
                        <button onClick={() => approve("queue")} disabled={!!busy || sent || selected.rejected} className="rounded-md border px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-40">Approve, send later</button>
                        <button onClick={regenerate} disabled={!!busy || sent} className="rounded-md border px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-40">{busy === "regen" ? "Rewriting…" : "Rewrite draft"}</button>
                        <button onClick={reject} disabled={!!busy || sent} className="rounded-md border border-rose-300 px-3 py-1.5 text-sm text-rose-700 hover:bg-rose-50 disabled:opacity-40">{selected.rejected ? "Undo" : "Not a fit"}</button>
                      </div>
                    </>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-sm text-slate-500">No draft yet. {selected.shortlistStatus === "shortlisted" ? "Run the pipeline to enrich and draft." : "Only shortlisted leads get drafts."}</p>
                      <button onClick={reject} disabled={!!busy} className="rounded-md border border-rose-300 px-3 py-1.5 text-sm text-rose-700 hover:bg-rose-50">{selected.rejected ? "Undo" : "Not a fit"}</button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
    </IcpContext.Provider>
  );
}
