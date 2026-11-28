"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Company, Funnel } from "@/lib/ui-types";
import { buildDemoCompanies } from "@/lib/demo-legal";
import AddCompanyModal from "./AddCompanyModal";
import CompetitorTab from "./CompetitorTab";
import ConfigTab from "./ConfigTab";
import { DemoContext } from "./demo-context";
import EventsTab from "./EventsTab";
import { DEFAULT_VIEW, IcpContext, type IcpView } from "./icp-context";
import OutreachStep from "./OutreachStep";
import Overview from "./Overview";
import PartnersTab from "./PartnersTab";
import PipelineStep from "./PipelineStep";
import SectorPage from "./SectorPage";
import Sidebar from "./Sidebar";
import { isStepId, STEPS, type StepId } from "./steps";
import type { OnMark, MarkAction } from "./StageControls";
import TopBar, { type ApiStatus } from "./TopBar";

export type { Company, Funnel };

/** A company picked in the pipeline to invite to an event or introduce to a partner. */
interface Focus { kind: "event" | "partner"; company: Company }

export default function Home() {
  const [step, setStepState] = useState<StepId>("overview");
  const [demo, setDemo] = useState(true);
  const [live, setLive] = useState<Company[]>([]);
  const [status, setStatus] = useState<ApiStatus | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToastState] = useState<{ msg: string; err?: boolean } | null>(null);
  const [menu, setMenu] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [focus, setFocus] = useState<Focus | null>(null);
  const [competitorNames, setCompetitorNames] = useState<string[]>([]);
  const [sectorKey, setSectorKey] = useState<string | null>(null);
  const [sectorMeta, setSectorMeta] = useState<{ baseline: { min_revenue_usd_m: number; min_employees: number; country: string }; serper: boolean; maxPerSearch: number } | null>(null);
  const [icp, setIcp] = useState<IcpView>(DEFAULT_VIEW);

  const demoCompanies = useMemo(() => buildDemoCompanies(), []);
  const companies = demo ? demoCompanies : live;
  const setToast = useCallback((t: { msg: string; err?: boolean } | null) => setToastState(t), []);
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToastState(null), 7000); return () => clearTimeout(id); }, [toast]);

  /* ---- step navigation (kept in the URL hash so Back works) ---- */
  const setStep = useCallback((s: StepId) => { setStepState(s); setMenu(false); try { window.history.pushState(null, "", `#${s}`); } catch { /* ignore */ } }, []);
  useEffect(() => {
    const read = () => { const h = window.location.hash.replace("#", ""); setStepState(isStepId(h) ? h : "overview"); };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  // Demo Mode is ON by default; the choice is remembered per browser.
  useEffect(() => { try { if (localStorage.getItem("sp-demo") === "0") setDemo(false); } catch { /* ignore */ } }, []);
  const toggleDemo = useCallback(() => { setDemo((d) => { const n = !d; try { localStorage.setItem("sp-demo", n ? "1" : "0"); } catch { /* ignore */ } return n; }); setSelectedId(null); setFocus(null); }, []);

  /* ---- live data ---- */
  const loadIcp = useCallback(async () => {
    try {
      const r = await fetch("/api/icp-config", { cache: "no-store" });
      if (!r.ok) return;
      const { config } = await r.json();
      setIcp({ criteria: config.criteria, scoringCriteria: (config.qualification_metrics as unknown[]).length, threshold: config.pass_threshold, industries: (config.target_verticals as { key: string; label: string; industry_context_prompt?: string }[]).filter((v) => v.key !== "other").map((v) => ({ key: v.key, label: v.label, blurb: (v.industry_context_prompt ?? "").split(/(?<=[.!?])s/)[0] ?? "" })) });
    } catch { /* keep the previous values */ }
  }, []);
  const load = useCallback(async () => {
    const r = await fetch("/api/companies", { cache: "no-store" });
    if (r.status === 401) { window.location.href = "/login"; return; }
    if (r.ok) setLive((await r.json()).companies);
  }, []);
  useEffect(() => {
    loadIcp();
    fetch("/api/status").then((r) => (r.status === 401 ? null : r.json())).then((j) => j && setStatus(j)).catch(() => {});
    fetch("/api/auth/me").then((r) => (r.ok ? r.json() : null)).then((j) => j && setMe(j.email)).catch(() => {});
    fetch("/api/competitors", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => j?.competitors && setCompetitorNames((j.competitors as { name: string }[]).map((c) => c.name))).catch(() => {});
  }, [loadIcp]);
  useEffect(() => {
    if (demo) return;
    load().catch(() => {});
    const t = setInterval(() => { if (document.visibilityState === "visible") load().catch(() => {}); }, 10000);
    return () => clearInterval(t);
  }, [demo, load]);

  async function signOut() { try { await fetch("/api/auth/logout", { method: "POST" }); } finally { window.location.href = "/login"; } }

  async function call(label: string, url: string, init?: RequestInit): Promise<{ ok: boolean; data: any }> {
    setBusy(label);
    try {
      const r = await fetch(url, init);
      const data = await r.json().catch(() => ({}));
      if (!r.ok) setToast({ msg: data.error || `Failed (${r.status})`, err: true });
      return { ok: r.ok, data };
    } catch (e) { setToast({ msg: (e as Error).message, err: true }); return { ok: false, data: {} }; } finally { setBusy(null); }
  }
  const post = (label: string, url: string, payload: unknown) => call(label, url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });

  const actions = {
    runPipeline: async () => { const r = await post("pipeline", "/api/pipeline", {}); if (r.ok) { setToast({ msg: `Pipeline finished (${(r.data.results as { log: string[] }[]).flatMap((x) => x.log).length} steps)` }); await load(); } },
    addToQueue: async () => {
      const txt = window.prompt("Domains to queue (comma, space or newline separated). Duplicates and already-processed domains are skipped:");
      if (!txt) return;
      const r = await post("enqueue", "/api/queue", { domains: txt });
      if (r.ok) { setToast({ msg: `Queued ${r.data.added.length}; skipped ${r.data.skipped.length}` }); await load(); }
    },
    runBatch: async () => { const r = await call("batch", "/api/cron/daily-batch?full=1", { method: "POST" }); if (r.ok) { setToast({ msg: `Batch run: ${r.data.job.processed} processed, ${r.data.job.failed} failed, ${r.data.queued} still queued` }); await load(); } },
    stepBatch: async () => { const r = await call("step", "/api/cron/daily-batch?chunk=1&wait=1", { method: "POST" }); if (r.ok) { setToast({ msg: `Step done: ${r.data.job.processed} processed so far today, ${r.data.queued} still waiting${r.data.hasMore ? ". Press again for the next ones." : "."}` }); await load(); } },
    seed: status?.strict ? undefined : async () => { const r = await post("seed", "/api/seed", {}); if (r.ok) { setToast({ msg: `Seeded ${r.data.seeded} sample companies` }); await load(); } },
    add: () => setShowAdd(true),
  };
  const onMark: OnMark = async (companyId, action: MarkAction, payload) => {
    const r = await post("stage", "/api/leads/stage", { companyId, action, ...payload });
    if (r.ok) { setToast({ msg: action === "contacted" ? "Marked as contacted." : action === "converted" ? "Marked as converted." : "Conversion undone." }); await load(); }
    return r.ok;
  };

  /* ---- jumps between steps ---- */
  const toOutreach = (c: Company) => { setSelectedId(c.id); setStep("outreach"); };
  const toEvents = (c: Company) => { setFocus({ kind: "event", company: c }); setStep("events"); };
  const toPartners = (c: Company) => { setFocus({ kind: "partner", company: c }); setStep("partners"); };

  const current = STEPS.find((s) => s.id === step)!;
  const liveOnly = (name: string) => demo ? <p className="mt-2 text-[12.5px] text-slate-500">Demo Mode: {name} always use your live stored data.</p> : null;

  return (
    <DemoContext.Provider value={{ demo }}>
      <IcpContext.Provider value={icp}>
        <div className="flex h-screen flex-col">
          <TopBar demo={demo} onToggleDemo={toggleDemo} status={status} me={me} onSignOut={signOut} onHome={() => setStep("overview")} onMenu={() => setMenu(true)} />
          <div className="flex min-h-0 flex-1">
            <Sidebar step={step} onStep={setStep} className="hidden lg:flex" />
            {menu && (
              <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-label="Steps">
                <div className="absolute inset-0 bg-ink/40" onClick={() => setMenu(false)} />
                <Sidebar step={step} onStep={setStep} className="relative h-full overflow-y-auto" />
              </div>
            )}

            <main className="min-h-0 min-w-0 flex-1 overflow-auto" aria-label={current.label}>
              {focus && (step === "events" || step === "partners") && focus.kind === (step === "events" ? "event" : "partner") && (
                <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-6 pt-5 text-[13px] sm:px-8">
                  <span className="text-slate-600">{focus.kind === "event" ? "Inviting" : "Introducing"} <b className="font-medium text-ink">{focus.company.name}</b> {focus.kind === "event" ? "to an event: pick one below." : "to a partner: pick one below."}</span>
                  <button onClick={() => setFocus(null)} className="text-slate-500 underline">Clear</button>
                </div>
              )}

              {step === "overview" && <Overview companies={companies} demo={demo} onStep={setStep} onToggleDemo={toggleDemo} />}
              {step === "icp" && <ConfigTab onRequalified={load} onSaved={loadIcp} setToast={setToast} />}
              {step === "market" && (
                <>
                  {liveOnly("competitor and market data")}
                  {sectorKey && sectorMeta ? (
                    <SectorPage nicheKey={sectorKey} baseline={sectorMeta.baseline} serper={sectorMeta.serper} maxPerSearch={sectorMeta.maxPerSearch} onBack={() => setSectorKey(null)} onChanged={load} setToast={setToast}
                      onOpenCompany={(id) => { setSelectedId(id); setStep("outreach"); }} />
                  ) : (
                    <CompetitorTab setToast={setToast}
                      onOpenSector={async (key) => { if (!sectorMeta) { const r = await fetch("/api/sectors"); if (r.ok) { const d = await r.json(); setSectorMeta({ baseline: d.baseline, serper: d.serper, maxPerSearch: d.maxPerSearch }); } } setSectorKey(key); }}
                      onFilterVertical={() => setStep("pipeline")} />
                  )}
                </>
              )}
              {step === "pipeline" && <PipelineStep companies={companies} demo={demo} busy={busy} actions={actions} onDraft={toOutreach} onEvent={toEvents} onPartner={toPartners} onMark={onMark} onChanged={load} setToast={setToast} onOpenSettings={() => setStep("icp")} />}
              {step === "outreach" && <OutreachStep companies={companies} selectedId={selectedId} onSelect={setSelectedId} demo={demo} post={post} call={call} reload={load} setToast={setToast} competitorNames={competitorNames} onGoPipeline={() => setStep("pipeline")} />}
              {step === "events" && <EventsTab setToast={setToast} onQueued={load} />}
              {step === "partners" && (<>{liveOnly("channel partner searches")}<PartnersTab setToast={setToast} /></>)}
            </main>
          </div>

          {toast && (
            <div role="status" className={`fixed bottom-5 left-1/2 z-50 flex max-w-[92vw] -translate-x-1/2 items-center gap-4 rounded-xl border bg-surface px-4 py-2.5 text-[13px] shadow-lg ${toast.err ? "border-rose-200 text-rose-700" : "text-ink"}`}>
              <span>{toast.msg}</span>
              <button onClick={() => setToastState(null)} className="text-slate-500 underline">Dismiss</button>
            </div>
          )}
          {showAdd && (
            <AddCompanyModal
              onClose={() => setShowAdd(false)}
              onDone={async (msg, id) => { setShowAdd(false); setToast({ msg }); await load(); if (id) { setSelectedId(id); setStep("outreach"); } }}
            />
          )}
        </div>
      </IcpContext.Provider>
    </DemoContext.Provider>
  );
}
