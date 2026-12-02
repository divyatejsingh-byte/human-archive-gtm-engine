"use client";
import { Fragment, useMemo, useState } from "react";
import type { Company } from "@/lib/ui-types";
import { FIT_CLASS, fitLabel, PILLARS, pillarState, PILLAR_WORD, STATUS_CLASS, statusTag } from "@/lib/friendly";
import { composeLinkedInNote, LINKEDIN_LIMIT } from "@/lib/linkedin-note";
import DiscoverPanel from "./DiscoverPanel";
import { CompanyAvatar, EmptyArt } from "./Visuals";
import StageControls, { OnMark } from "./StageControls";
import { fmtRevenue } from "./Badges";
import { safeUrl } from "@/lib/safe-url";
import { useEscape } from "./useEscape";

type Filter = "all" | "fit" | "other";
const DOT: Record<string, string> = { full: "bg-emerald-500", partial: "bg-amber-400", none: "bg-slate-300" };

/** The eight reasons a company fits, as small colour dots with a plain-English tooltip. */
function Dots({ c }: { c: Company }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {PILLARS.map((p) => {
        const m = c.scoreBreakdown?.metrics.find((x) => x.id === p.id);
        if (!m) return <span key={p.id} className="h-2.5 w-2.5 rounded-full bg-slate-200" title={`${p.name}: not checked yet`} />;
        const st = pillarState(m.points, m.max);
        return <span key={p.id} tabIndex={0} aria-label={`${p.name}: ${PILLAR_WORD[st]}`} title={`${p.name} — ${PILLAR_WORD[st]}. ${m.reason}`} className={`h-2.5 w-2.5 cursor-help rounded-full ${DOT[st]}`} />;
      })}
    </span>
  );
}

function FitMeter({ score }: { score: number | null }) {
  const f = fitLabel(score);
  return (
    <div className="w-36">
      <div className="flex items-center justify-between gap-2">
        <span className={`pill ${FIT_CLASS[f.tone].badge} !px-2 !py-0.5`}>{score == null ? f.label : `${f.label} · ${score}`}</span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuenow={score ?? 0} aria-valuemin={0} aria-valuemax={100} aria-label="Fit score">
        <div className={`h-full rounded-full ${FIT_CLASS[f.tone].bar}`} style={{ width: `${Math.max(0, Math.min(100, score ?? 0))}%` }} />
      </div>
    </div>
  );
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
  useEscape(!!note, () => setNote(null));

  const rows = useMemo(() => {
    const list = companies.filter((c) => (filter === "fit" ? c.shortlistStatus === "shortlisted" : filter === "other" ? c.shortlistStatus !== "shortlisted" : true));
    return list.sort((a, b) => (b.icpScore ?? -1) - (a.icpScore ?? -1));
  }, [companies, filter]);
  const fitCount = companies.filter((c) => c.shortlistStatus === "shortlisted").length;

  async function copy(t: string) { try { await navigator.clipboard.writeText(t); setToast({ msg: "Copied. Paste it into LinkedIn yourself; this app never contacts LinkedIn." }); } catch { setToast({ msg: "Could not copy. Select the text and copy it.", err: true }); } }

  return (
    <div className="page max-w-[1200px]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-[13.5px]">
          {([["all", `All companies · ${companies.length}`], ["fit", `Good matches · ${fitCount}`], ["other", `Not a match · ${companies.length - fitCount}`]] as [Filter, string][]).map(([k, label]) => (
            <button key={k} onClick={() => setFilter(k)} className={`rounded-full px-3.5 py-1.5 transition ${filter === k ? "bg-accent font-medium text-white shadow-card" : "bg-surface text-slate-600 shadow-card hover:bg-tint hover:text-accent-text"}`}>{label}</button>
          ))}
        </div>
        {!demo && (
          <div className="flex items-center gap-2">
            <button onClick={actions.add} className="btn-accent px-4 py-2 text-sm">Add a company</button>
            <details className="relative">
              <summary className="btn-secondary cursor-pointer list-none px-4 py-2 text-sm [&::-webkit-details-marker]:hidden">More actions</summary>
              <div className="absolute right-0 z-20 mt-2 w-72 rounded-2xl border bg-surface p-2 text-sm shadow-lift">
                {[
                  ["Score companies and write emails", actions.runPipeline, busy === "pipeline"],
                  ["Add websites to look at", actions.addToQueue, false],
                  ["Read all waiting websites", actions.runBatch, busy === "batch"],
                  ["Read the next waiting website", actions.stepBatch, busy === "step"],
                ].map(([label, fn, working]) => (
                  <button key={label as string} onClick={fn as () => void} disabled={!!busy} className="block w-full rounded-xl px-3 py-2 text-left hover:bg-tint disabled:opacity-50">{working ? "Working…" : (label as string)}</button>
                ))}
                {actions.seed && <button onClick={actions.seed} disabled={!!busy} className="block w-full rounded-xl px-3 py-2 text-left hover:bg-tint disabled:opacity-50">Load sample companies</button>}
                <a href="/api/export" className="block rounded-xl px-3 py-2 hover:bg-tint">Download approved emails</a>
                <button onClick={onOpenSettings} className="block w-full rounded-xl px-3 py-2 text-left hover:bg-tint">Change who you target (Step 01)</button>
              </div>
            </details>
          </div>
        )}
      </div>

      {!demo && (
        <details className="card section group">
          <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-4 text-[14.5px] font-medium text-ink [&::-webkit-details-marker]:hidden">
            Find 10 new companies
            <span className="text-xs font-normal text-slate-500 group-open:hidden">We look for companies like your audience, then check each website</span>
          </summary>
          <div className="border-t p-1"><DiscoverPanel onChanged={onChanged} onOpen={(id) => setOpen(id)} setToast={setToast} /></div>
        </details>
      )}

      <div className="mt-5">
        <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-[12.5px] text-slate-500">
          <span>Eight reasons a company fits (hover a dot):</span>
          <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-emerald-500" />strong match</span>
          <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-amber-400" />partial</span>
          <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-slate-300" />not a match</span>
        </div>

        <div className="card overflow-x-auto">
          {!rows.length ? <EmptyArt title={companies.length ? "Nothing here" : "No companies yet"} hint={companies.length ? "Try another filter." : "Add a website, or let us find 10 new companies for you."} /> : (
            <table className="w-full min-w-[960px] text-left text-sm">
              <thead>
                <tr className="border-b">
                  <th className="px-5 py-3 font-medium">Company</th>
                  <th className="font-medium">How well it fits</th>
                  <th className="font-medium">Why it fits</th>
                  <th className="font-medium">Status</th>
                  <th className="pr-5 text-right font-medium">What next?</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => {
                  const isOpen = open === c.id;
                  const tag = statusTag(c);
                  return (
                    <Fragment key={c.id}>
                      <tr className={`border-b last:border-0 transition hover:bg-tint/50 ${c.rejected ? "opacity-50" : ""}`}>
                        <td className="px-5 py-3.5">
                          <button onClick={() => setOpen(isOpen ? null : c.id)} className="flex items-center gap-3 text-left" aria-expanded={isOpen}>
                            <CompanyAvatar name={c.name} size={38} />
                            <span className="min-w-0"><span className="block font-semibold text-ink">{c.name}</span><span className="block text-xs text-slate-500">{c.demo?.hq || c.domain}</span></span>
                          </button>
                        </td>
                        <td><FitMeter score={c.icpScore} /></td>
                        <td><Dots c={c} /></td>
                        <td>{tag ? <span className={`pill whitespace-nowrap ${STATUS_CLASS[tag]}`}>{tag}</span> : <span className="text-xs text-slate-400">–</span>}</td>
                        <td className="whitespace-nowrap py-2 pr-5 text-right">
                          <button onClick={() => onDraft(c)} className="rounded-xl bg-orange-600 px-3.5 py-2 text-[13px] font-medium text-white shadow-card transition hover:brightness-95">Write Email</button>
                          <button onClick={() => setNote({ c, text: composeLinkedInNote(c) })} className="ml-1.5 rounded-xl border bg-surface px-3 py-2 text-[13px] font-medium text-slate-700 shadow-card transition hover:bg-slate-100">LinkedIn Note</button>
                          <button onClick={() => onEvent(c)} className="ml-1.5 rounded-xl border bg-surface px-3 py-2 text-[13px] font-medium text-slate-700 shadow-card transition hover:bg-slate-100">Invite to Event</button>
                          <button onClick={() => onPartner(c)} className="ml-1 rounded-xl px-2.5 py-2 text-[12.5px] text-slate-500 hover:bg-slate-100 hover:text-ink">Partner Intro</button>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="border-b bg-slate-50/70">
                          <td colSpan={5} className="px-5 py-5">
                            <div className="grid gap-8 md:grid-cols-2">
                              <div>
                                <h3 className="mb-3 text-[14px]">Why this company fits</h3>
                                <ul className="space-y-2 text-[13px]">
                                  {PILLARS.map((p) => {
                                    const m = c.scoreBreakdown?.metrics.find((x) => x.id === p.id);
                                    if (!m) return null;
                                    const st = pillarState(m.points, m.max);
                                    return <li key={p.id} className="flex gap-2.5"><i className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${DOT[st]}`} /><span className="text-slate-700"><span className="font-medium text-ink">{p.name}.</span> {m.reason}</span></li>;
                                  })}
                                  {!c.scoreBreakdown && <li className="text-slate-500">Not scored yet.</li>}
                                </ul>
                              </div>
                              <div>
                                <h3 className="mb-3 text-[14px]">Quick facts and where we found them</h3>
                                <dl className="facts-grid grid grid-cols-[96px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[13px]">
                                  <dt className="text-slate-500">Offices</dt><dd>{c.estimatedLocations ?? "unknown"}</dd>
                                  <dt className="text-slate-500">People</dt><dd>{c.employeeCount?.toLocaleString("en-US") ?? "unknown"}</dd>
                                  <dt className="text-slate-500">Revenue</dt><dd>{fmtRevenue(c.revenueUsdM)}</dd>
                                  <dt className="text-slate-500">Tools</dt><dd>{c.detectedTools.join(", ") || "none named publicly"}</dd>
                                </dl>
                                <ul className="mt-3 space-y-1 text-[12.5px]">
                                  {c.snapshots.slice(0, 5).map((s) => <li key={s.id}><a href={safeUrl(s.url) || undefined} target="_blank" rel="noreferrer" className="inline-flex items-start gap-1 break-all text-cobalt hover:underline">{s.url}<svg className="mt-0.5 shrink-0" width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4.5 2.5h-2v7h7v-2M7 2.5h2.5V5M9.5 2.5 5.5 6.5" /></svg></a></li>)}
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
        <div role="dialog" aria-modal="true" aria-label="LinkedIn note" className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 p-4" onMouseDown={(e) => e.target === e.currentTarget && setNote(null)}>
          <div role="dialog" aria-label="LinkedIn connection note" onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-2xl border bg-surface p-6 shadow-lift">
            <h2 className="text-[17px]">LinkedIn note for {note.c.name}</h2>
            <p className="mt-1 text-[13px] text-slate-500">A short connection note built only from facts we hold. You send it yourself.</p>
            <textarea value={note.text} onChange={(e) => setNote({ ...note, text: e.target.value })} rows={5} className="mt-3 w-full rounded-xl border px-3 py-2 text-[14px]" />
            <div className="mt-1 text-xs"><span className={note.text.length > LINKEDIN_LIMIT ? "text-rose-600" : "text-slate-500"}>{note.text.length} of {LINKEDIN_LIMIT} characters</span></div>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setNote(null)} className="btn-secondary px-4 py-2 text-sm">Close</button>
              <button onClick={() => copy(note.text)} disabled={note.text.length > LINKEDIN_LIMIT} className="btn-accent px-4 py-2 text-sm">Copy note</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
