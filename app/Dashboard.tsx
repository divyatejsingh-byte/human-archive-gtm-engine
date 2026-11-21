"use client";
import DiscoverPanel from "./DiscoverPanel";

import type { Company, Funnel } from "./page";
import StageControls, { OnMark } from "./StageControls";
import { DwBadge, verifLabel } from "./Badges";
import { CompanyAvatar, DwDonut, EmptyArt, IcpMap } from "./Visuals";
import FitBars from "./FitBars";

export const STAGE_META = [
  // Funnel ramp: slate -> indigo -> deep indigo -> emerald (converted = success).
  { key: "scraped", label: "Found", short: "Found", color: "#B9B2A6", pill: "pill-neutral", ring: "ring-cobalt", hint: "Companies we found or you added" },
  { key: "qualified", label: "Good fit", short: "Good fit", color: "#8D74F5", pill: "pill-ok", ring: "ring-cobalt", hint: "Match who we target" },
  { key: "contacted", label: "Contacted", short: "Contacted", color: "#1D3CE0", pill: "pill-brand", ring: "ring-cobalt", hint: "We emailed them" },
  { key: "converted", label: "Won", short: "Won", color: "#17794F", pill: "pill-ok", ring: "ring-cobalt", hint: "Replied, booked a call or said yes" },
] as const;

const pct = (n: number | null) => (n == null ? "–" : `${n}%`);
const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const verifTone = (v: string) => (v === "valid" ? "bg-emerald-50 text-emerald-600 border border-emerald-200" : v === "accept_all" ? "bg-amber-50 text-amber-600 border border-amber-200" : v === "invalid" ? "bg-rose-50 text-rose-600 border border-rose-200" : "bg-slate-50 text-slate-600 border border-slate-200");
const rank = (s: string) => STAGE_META.findIndex((m) => m.key === s);

export function StageBadge({ stage }: { stage: string }) {
  const m = STAGE_META[Math.max(0, rank(stage))];
  return <span className={`pill ${m.pill}`}>{m.short.toLowerCase()}</span>;
}

function StackedBar({ counts, max }: { counts: number[]; max: number }) {
  const seg = [counts[0] - counts[1], counts[1] - counts[2], counts[2] - counts[3], counts[3]];
  return (
    <div className="flex h-3 overflow-hidden rounded bg-slate-100" style={{ width: `${max ? Math.max(6, (counts[0] / max) * 100) : 0}%` }}>
      {seg.map((n, i) => n > 0 && <div key={i} style={{ flex: n, background: STAGE_META[i].color }} title={`${STAGE_META[i].short} (stopped here): ${n}`} />)}
    </div>
  );
}

function Breakdown({ title, rows }: { title: string; rows: Funnel["byVertical"] }) {
  const max = Math.max(1, ...rows.map((r) => r.counts[0]));
  return (
    <div className="rounded-2xl border bg-white shadow-xs p-4">
      <h3 className="mb-3 text-sm font-semibold">{title}</h3>
      {!rows.length ? <p className="text-sm text-slate-500">No data yet.</p> : (
        <div className="space-y-3">
          {rows.map((r) => (
            <div key={r.key}>
              <div className="mb-1 flex items-baseline justify-between text-xs">
                <span className="font-medium">{r.label}</span>
                <span className="tabular-nums text-slate-500">{r.counts.join(" → ")}</span>
              </div>
              <StackedBar counts={r.counts} max={max} />
            </div>
          ))}
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500">
        {STAGE_META.map((m) => <span key={m.key} className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm" style={{ background: m.color }} />{m.short}</span>)}
        <span className="ml-auto">counts: scraped → qualified → contacted → converted</span>
      </div>
    </div>
  );
}

export default function Dashboard({ companies, funnel, stageFilter, setStageFilter, onOpen, onMark, onEditIcp, onChanged, setToast }: {
  onEditIcp: () => void;
  onChanged: () => Promise<void> | void;
  setToast: (t: { msg: string; err?: boolean }) => void;
  companies: Company[];
  funnel: Funnel | null;
  stageFilter: string | null;
  setStageFilter: (s: string | null) => void;
  onOpen: (id: string) => void;
  onMark: OnMark;
}) {
  if (!funnel) return <div className="p-8 text-sm text-slate-500">Loading funnel…</div>;
  const rates = [null, funnel.rates.scrapedToQualified, funnel.rates.qualifiedToContacted, funnel.rates.contactedToConverted];
  const rateLabel = [null, "Found → Good fit", "Good fit → Contacted", "Contacted → Won"];
  const top = Math.max(1, funnel.stages[0].reached);
  const rows = companies
    .filter((c) => !stageFilter || c.stage === stageFilter)
    .sort((a, b) => rank(b.stage) - rank(a.stage) || (b.icpScore ?? -1) - (a.icpScore ?? -1));
  const filterMeta = STAGE_META.find((m) => m.key === stageFilter);

  return (
    <div className="min-h-0 flex-1 overflow-auto bg-slate-50 p-4">
      <div className="mx-auto max-w-7xl space-y-4">
        <div>
          <h2 className="text-3xl">Pipeline</h2>
          <p className="mt-1 text-[15px] text-slate-600">Every company, from first scan to a won deal. Click a box to filter the list below.</p>
        </div>
        <DiscoverPanel onChanged={onChanged} onOpen={onOpen} setToast={setToast} />
        {/* KPI cards */}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {STAGE_META.map((m, i) => {
            const s = funnel.stages[i];
            const active = stageFilter === m.key;
            return (
              <button key={m.key} onClick={() => setStageFilter(active ? null : m.key)} title={`Click to filter the table to leads currently in "${m.short}"`}
                className={`rounded-2xl border bg-white shadow-xs p-4 text-left transition hover:shadow-md ${active ? `ring-2 ${m.ring}` : ""}`}>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-slate-600">{m.label}</span>
                  <i className="h-2.5 w-2.5 rounded-full" style={{ background: m.color }} />
                </div>
                <div className="mt-1 text-3xl font-semibold tabular-nums">{s.reached}</div>
                <div className="mt-1 flex items-center gap-2 text-xs">
                  <span className={`rounded-full px-1.5 py-0.5 font-medium ${s.delta7 > 0 ? "bg-emerald-50 text-emerald-600 border border-emerald-200" : "bg-slate-100 text-slate-500"}`}>{s.delta7 > 0 ? "+" : ""}{s.delta7} this week</span>
                  <span className="text-slate-500">{s.current} here right now</span>
                </div>
                <div className="mt-2 border-t pt-2 text-xs text-slate-500">
                  {rateLabel[i] ? <><span>{rateLabel[i]}</span> <b className="text-slate-800">{pct(rates[i])}</b></> : <span>{m.hint}</span>}
                  {i === 3 && funnel.dealValue > 0 && <div className="mt-0.5">Est. pipeline won: <b className="text-slate-800">{money(funnel.dealValue)}</b></div>}
                </div>
              </button>
            );
          })}
        </div>

        {/* Funnel chart + breakdowns */}
        <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
          <div className="rounded-2xl border bg-white shadow-xs p-4">
            <h3 className="mb-3 text-sm font-semibold">How companies move along <span className="font-normal text-slate-400">· everyone who got this far</span></h3>
            <div className="space-y-1">
              {STAGE_META.map((m, i) => {
                const s = funnel.stages[i];
                return (
                  <div key={m.key}>
                    {i > 0 && <div className="py-0.5 text-center text-xs text-slate-400">↓ {pct(rates[i])}</div>}
                    <div className="mx-auto flex h-11 items-center justify-center rounded-md px-3 text-sm font-medium text-white transition-all" style={{ width: `${Math.max(14, (s.reached / top) * 100)}%`, background: m.color }}>
                      {m.short} · {s.reached}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="space-y-4">
            <Breakdown title="By industry" rows={funnel.byVertical} />
            <Breakdown title="Where they came from" rows={funnel.bySource} />
          </div>
        </div>

        {/* Who fits */}
        <div className="grid gap-4 lg:grid-cols-[1.7fr_1fr]">
          <div className="rounded-2xl border bg-white p-5 shadow-xs">
            <div className="flex items-start justify-between gap-3"><h3 className="text-xl">Who fits</h3><button onClick={onEditIcp} className="btn-secondary shrink-0 px-3 py-1.5 text-xs">Edit ICP</button></div>
            <p className="mb-3 mt-1 text-[13px] text-slate-600">Each dot is a company, placed by headcount and revenue. Dots inside the shaded zone meet both size rules. Click a dot to open it.</p>
            <IcpMap companies={companies} onOpen={onOpen} />
          </div>
          <div className="space-y-4">
            <div className="rounded-2xl border bg-white p-5 shadow-xs">
              <h3 className="text-xl">Fit scores</h3>
              <p className="mb-3 mt-1 text-[13px] text-slate-600">How each company scored against who we target.</p>
              <FitBars companies={companies} onOpen={onOpen} />
            </div>
            <div className="rounded-2xl border bg-white p-5 shadow-xs">
              <h3 className="text-xl">Data warehouses</h3>
              <div className="mt-3"><DwDonut companies={companies} /></div>
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="rounded-2xl border bg-white shadow-xs">
          <div className="flex flex-wrap items-center gap-2 border-b p-3">
            <h3 className="text-sm font-semibold">Leads</h3>
            {filterMeta ? (
              <span className="rounded-full px-2 py-0.5 text-xs font-medium text-white" style={{ background: filterMeta.color }}>Showing leads currently in “{filterMeta.short}” ({rows.length})</span>
            ) : <span className="text-xs text-slate-500">All leads ({rows.length})</span>}
            {stageFilter && <button onClick={() => setStageFilter(null)} className="text-xs text-cobalt underline">clear filter</button>}
            <span className="ml-auto text-xs text-slate-400">Click a row to open it in Review & Send</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr><th className="px-3 py-2">Company</th><th>Vertical</th><th title="Data warehouse detected (highlight only, not scored)">Data warehouse</th><th>Source</th><th>Stage</th><th>Fit</th><th>POC</th><th className="pr-3 text-right">Next step</th></tr>
              </thead>
              <tbody>
                {rows.map((c) => {
                  const p = c.contacts.find((k) => k.isPrimary) ?? c.contacts[0];
                  return (
                    <tr key={c.id} onClick={() => onOpen(c.id)} className={`cursor-pointer border-t hover:bg-slate-50 ${c.rejected ? "opacity-50" : ""}`}>
                      <td className="px-3 py-2"><div className="flex items-start gap-2.5"><CompanyAvatar name={c.name} domain={c.domain} size={30} /><div className="min-w-0">
                        <div className="font-medium">{c.name}</div>
                        <div className="text-xs text-slate-500">{c.domain}{c.stage === "converted" && c.conversionNote ? ` · “${c.conversionNote.slice(0, 50)}${c.conversionNote.length > 50 ? "…" : ""}”` : ""}</div>
                      </div></div></td>
                      <td className="pr-2 text-xs text-slate-600">{c.vertical?.replace(/_/g, " ") ?? "—"}</td>
                      <td className="pr-2">{c.analyzedAt ? <DwBadge has={c.hasDataWarehouse} note={c.dataWarehouseNote} /> : <span className="text-xs text-slate-400">–</span>}</td>
                      <td>{c.source === "custom_entry" ? <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-800">Custom Entry</span> : <span className="text-xs text-slate-500">Found by scan</span>}</td>
                      <td><StageBadge stage={c.stage} /></td>
                      <td className="text-xs">{c.icpScore ?? (c.manuallyQualified ? "manual" : "–")}</td>
                      <td className="pr-2 text-xs">{p ? <><div>{p.name}</div><span className={`rounded-full px-1.5 py-0.5 text-[11px] font-medium ${verifTone(p.verificationStatus)}`}>{verifLabel(p.verificationStatus)}</span></> : "—"}</td>
                      <td className="pr-3 text-right"><StageControls lead={c} onMark={onMark} compact /></td>
                    </tr>
                  );
                })}
                {!rows.length && <tr><td colSpan={8}><EmptyArt title={companies.length ? "Nothing in this stage" : "No companies yet"} hint={companies.length ? "Pick another box above, or clear the filter." : "Load the sample companies, or add a website to scan."} /></td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
