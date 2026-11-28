"use client";
import { Fragment, useMemo, useState } from "react";
import type { Company } from "@/lib/ui-types";
import { composeLinkedInNote, LINKEDIN_LIMIT } from "@/lib/linkedin-note";
import DiscoverPanel from "./DiscoverPanel";
import { CompanyAvatar, EmptyArt } from "./Visuals";
import StageControls, { OnMark } from "./StageControls";
import { fmtRevenue } from "./Badges";

/** The eight ICP criteria, in order, with short column names. */
const CRITERIA: { id: string; short: string }[] = [
  { id: "industry_fit", short: "Industry" }, { id: "geography_fit", short: "Geo" }, { id: "headcount_in_range", short: "Size" }, { id: "revenue_in_range", short: "Revenue" },
  { id: "multi_location", short: "Offices" }, { id: "lean_marketing", short: "Lean mktg" }, { id: "legacy_tool_detected", short: "Tools" }, { id: "growth_or_ma_signal", short: "Growth" },
];
type Filter = "all" | "fit" | "other";

function Cell({ c, id }: { c: Company; id: string }) {
  const m = c.scoreBreakdown?.metrics.find((x) => x.id === id);
  if (!m) return <span className="text-slate-300">–</span>;
  const tone = m.points >= m.max ? "text-emerald-600" : m.points === 0 ? "text-slate-400" : "text-amber-600";
  return <span title={`${m.name}: ${m.reason}`} className={`cursor-help font-mono text-[12px] tabular-nums ${tone}`}>{m.points}<span className="text-slate-400">/{m.max}</span></span>;
}

export default function PipelineStep({ companies, demo, busy, actions, onDraft, onEvent, onPartner, onMark, onChanged, setToast, onOpenSettings }: {
  companies: Company[]; demo: boolean; busy: string | null;
  actions: { runPipeline: () => void; addToQueue: () => void; runBatch: () => void; stepBatch: () => void; seed?: () => void; add: () => void };
  onDraft: (c: Company) => void; onEvent: (c: Company) => void; onPartner: (c: Company) => void;
  onMark: OnMark; onChanged: () => Promise<void> | void; setToast: (t: { msg: string; err?: boolean }) => void; onOpenSettings: () => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState<{ c: Company; text: string } | null>(null);

  const rows = useMemo(() => {
    const list = companies.filter((c) => (filter === "fit" ? c.shortlistStatus === "shortlisted" : filter === "other" ? c.shortlistStatus !== "shortlisted" : true));
    return list.sort((a, b) => (b.icpScore ?? -1) - (a.icpScore ?? -1));
  }, [companies, filter]);
  const fitCount = companies.filter((c) => c.shortlistStatus === "shortlisted").length;

  async function copy(t: string) { try { await navigator.clipboard.writeText(t); setToast({ msg: "Copied. Paste it into LinkedIn yourself; this app never contacts LinkedIn." }); } catch { setToast({ msg: "Could not copy. Select the text and copy it.", err: true }); } }

  return (
    <div className="page max-w-[1200px]">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Target Pipeline</h1>
          <p className="page-lead">{demo ? `${companies.length} real US mid-market law firms, each scored on your eight ICP criteria from sourced facts.` :"Every company, scored on your eight ICP criteria. Pick who to contact next."}</p>
        </div>
        {!demo && (
          <div className="flex items-center gap-2">
            <button onClick={actions.add} className="btn-primary px-4 py-2 text-sm">Add a company</button>
            <details className="relative">
              <summary className="btn-secondary cursor-pointer list-none px-4 py-2 text-sm [&::-webkit-details-marker]:hidden">Actions</summary>
              <div className="absolute right-0 z-20 mt-2 w-72 rounded-xl border bg-surface p-2 text-sm shadow-lg">
                {[
                  ["Score, find contacts and write emails", actions.runPipeline, busy === "pipeline"],
                  ["Add websites to scan", actions.addToQueue, false],
                  ["Scan queued websites", actions.runBatch, busy === "batch"],
                  ["Scan the next waiting website", actions.stepBatch, busy === "step"],
                ].map(([label, fn, working]) => (
                  <button key={label as string} onClick={fn as () => void} disabled={!!busy} className="block w-full rounded-lg px-3 py-2 text-left hover:bg-slate-100 disabled:opacity-50">{working ? "Working…" : (label as string)}</button>
                ))}
                {actions.seed && <button onClick={actions.seed} disabled={!!busy} className="block w-full rounded-lg px-3 py-2 text-left hover:bg-slate-100 disabled:opacity-50">Load sample companies</button>}
                <a href="/api/export" className="block rounded-lg px-3 py-2 hover:bg-slate-100">Download approved emails</a>
                <button onClick={onOpenSettings} className="block w-full rounded-lg px-3 py-2 text-left hover:bg-slate-100">Edit the ICP (Step 01)</button>
              </div>
            </details>
          </div>
        )}
      </div>

      {!demo && (
        <details className="card section group">
          <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-[14px] font-medium text-ink [&::-webkit-details-marker]:hidden">
            Find 10 new companies
            <span className="text-xs font-normal text-slate-500 group-open:hidden">Gemini proposes, Google checks, the scan decides</span>
          </summary>
          <div className="border-t p-1"><DiscoverPanel onChanged={onChanged} onOpen={(id) => setOpen(id)} setToast={setToast} /></div>
        </details>
      )}

      <div className="section">
        <div className="mb-3 flex flex-wrap items-center gap-2 text-[13px]">
          {([["all", `All ${companies.length}`], ["fit", `Good fit ${fitCount}`], ["other", `Not a fit ${companies.length - fitCount}`]] as [Filter, string][]).map(([k, label]) => (
            <button key={k} onClick={() => setFilter(k)} className={`rounded-lg px-3 py-1.5 ${filter === k ? "bg-slate-100 font-medium text-ink" : "text-slate-600 hover:bg-slate-50"}`}>{label}</button>
          ))}
          <span className="ml-auto text-xs text-slate-500">Hover a score for the reason</span>
        </div>

        <div className="card overflow-x-auto">
          {!rows.length ? <EmptyArt title={companies.length ? "Nothing here" : "No companies yet"} hint={companies.length ? "Try another filter." : "Add a website to scan, or find new companies."} /> : (
            <table className="w-full min-w-[1040px] text-left text-sm">
              <thead>
                <tr className="border-b">
                  <th className="px-4 py-2.5 font-medium">Company</th>
                  <th className="font-medium">Fit</th>
                  {CRITERIA.map((k) => <th key={k.id} className="px-1.5 text-center font-medium">{k.short}</th>)}
                  <th className="pr-4 text-right font-medium">Next actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => {
                  const isOpen = open === c.id;
                  return (
                    <Fragment key={c.id}>
                      <tr className={`border-b last:border-0 hover:bg-slate-50 ${c.rejected ? "opacity-50" : ""}`}>
                        <td className="px-4 py-3">
                          <button onClick={() => setOpen(isOpen ? null : c.id)} className="flex items-center gap-2.5 text-left" aria-expanded={isOpen}>
                            <CompanyAvatar name={c.name} domain={c.domain} size={28} />
                            <span className="min-w-0"><span className="block font-medium text-ink">{c.name}</span><span className="block text-xs text-slate-500">{c.demo?.hq || c.domain}</span></span>
                          </button>
                        </td>
                        <td><span className={`font-semibold tabular-nums ${c.shortlistStatus === "shortlisted" ? "text-emerald-600" : "text-slate-500"}`}>{c.icpScore ?? "–"}</span></td>
                        {CRITERIA.map((k) => <td key={k.id} className="px-1.5 text-center"><Cell c={c} id={k.id} /></td>)}
                        <td className="whitespace-nowrap py-2 pr-4 text-right">
                          <button onClick={() => onDraft(c)} className="btn-secondary px-3 py-1.5 text-[12.5px]">Draft Email</button>
                          <span className="ml-1 inline-flex gap-0.5 text-[12.5px]">
                            <button onClick={() => setNote({ c, text: composeLinkedInNote(c) })} className="rounded-md px-2 py-1.5 text-slate-600 hover:bg-slate-100 hover:text-ink">LinkedIn Note</button>
                            <button onClick={() => onEvent(c)} className="rounded-md px-2 py-1.5 text-slate-600 hover:bg-slate-100 hover:text-ink">Event Invite</button>
                            <button onClick={() => onPartner(c)} className="rounded-md px-2 py-1.5 text-slate-600 hover:bg-slate-100 hover:text-ink">Partner Intro</button>
                          </span>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="border-b bg-slate-50/60">
                          <td colSpan={CRITERIA.length + 3} className="px-4 py-4">
                            <div className="grid gap-6 md:grid-cols-2">
                              <div>
                                <h3 className="mb-2 text-[13.5px]">Why this score</h3>
                                <ul className="space-y-1.5 text-[12.5px]">
                                  {c.scoreBreakdown?.metrics.map((m) => <li key={m.id} className="flex gap-2"><span className="w-12 shrink-0 font-mono tabular-nums text-slate-500">{m.points}/{m.max}</span><span className="text-slate-700"><span className="font-medium text-ink">{m.name}.</span> {m.reason}</span></li>)}
                                  {!c.scoreBreakdown && <li className="text-slate-500">Not scored yet.</li>}
                                </ul>
                              </div>
                              <div>
                                <h3 className="mb-2 text-[13.5px]">Facts and sources</h3>
                                <dl className="facts-grid grid grid-cols-[96px_minmax(0,1fr)] gap-x-3 gap-y-1 text-[12.5px]">
                                  <dt className="text-slate-500">Offices</dt><dd>{c.estimatedLocations ?? "unknown"}</dd>
                                  <dt className="text-slate-500">Headcount</dt><dd>{c.employeeCount?.toLocaleString("en-US") ?? "unknown"}</dd>
                                  <dt className="text-slate-500">Revenue</dt><dd>{fmtRevenue(c.revenueUsdM)}</dd>
                                  <dt className="text-slate-500">Tools</dt><dd>{c.detectedTools.join(", ") || "none public"}</dd>
                                </dl>
                                <ul className="mt-3 space-y-1 text-[12.5px]">
                                  {c.snapshots.slice(0, 5).map((s) => <li key={s.id}><a href={s.url} target="_blank" rel="noreferrer" className="break-all text-cobalt hover:underline">{s.url}</a></li>)}
                                </ul>
                                {!demo && <div className="mt-3"><StageControls lead={c} onMark={onMark} compact /></div>}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {note && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 p-4" onClick={() => setNote(null)}>
          <div role="dialog" aria-label="LinkedIn connection note" onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-xl border bg-surface p-5 shadow-xl">
            <h2 className="text-[16px]">LinkedIn note for {note.c.name}</h2>
            <p className="mt-1 text-[12.5px] text-slate-500">A short connection note built only from facts we hold. You send it yourself.</p>
            <textarea value={note.text} onChange={(e) => setNote({ ...note, text: e.target.value })} rows={5} className="mt-3 w-full rounded-lg border px-3 py-2 text-[14px]" />
            <div className="mt-1 flex items-center justify-between text-xs"><span className={note.text.length > LINKEDIN_LIMIT ? "text-rose-600" : "text-slate-500"}>{note.text.length} of {LINKEDIN_LIMIT} characters</span></div>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setNote(null)} className="btn-secondary px-4 py-2 text-sm">Close</button>
              <button onClick={() => copy(note.text)} disabled={note.text.length > LINKEDIN_LIMIT} className="btn-primary px-4 py-2 text-sm">Copy note</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
