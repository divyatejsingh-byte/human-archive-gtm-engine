"use client";
import { useMemo, useState } from "react";
import type { Company } from "@/lib/ui-types";
import type { DemoFilters } from "@/lib/demo-icp";
import { buildSectorNarrative, DEMO_SECTORS, type DemoSector, type SourceLink } from "@/lib/demo-market";

const TITLES: Record<number, string> = { 1: "1. Market Overview", 2: "2. Active ICP Recap", 3: "3. Competitors & Weaknesses in This Sector", 4: "4. Sortment's Differentiation" };

function ExternalIcon() {
  return <svg className="mt-1 shrink-0" width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-label="Opens in a new tab"><path d="M4.5 2.5h-2v7h7v-2M7 2.5h2.5V5M9.5 2.5 5.5 6.5" /></svg>;
}
function Source({ s }: { s: SourceLink }) {
  return (
    <a href={s.url} target="_blank" rel="noreferrer" title={`"${s.quote}"`} className="mt-1 inline-flex items-start gap-1 text-[12px] text-cobalt hover:underline">{s.label}<ExternalIcon /></a>
  );
}

/**
 * Demo Step 02: the four-part story for three sectors. Census numbers, the 12 verified firms, and rival facts that were each checked against the
 * rival's own page. Static and offline (no network, no database).
 */
export default function DemoMarketStep({ companies, allFirms, filters }: { companies: Company[]; allFirms: Company[]; filters: DemoFilters }) {
  const [sector, setSector] = useState<DemoSector>("legal");
  const parts = useMemo(() => buildSectorNarrative(sector, { companies, allFirms, filters }), [sector, companies, allFirms, filters]);
  return (
    <div className="page">
      <div role="tablist" aria-label="Sector" className="inline-flex flex-wrap gap-1 rounded-full bg-slate-100 p-1 text-[13px]">
        {DEMO_SECTORS.map((s) => (
          <button key={s.id} role="tab" aria-selected={sector === s.id} onClick={() => setSector(s.id)} className={`rounded-full px-4 py-1.5 transition ${sector === s.id ? "bg-surface font-semibold text-accent-text shadow-card" : "text-slate-600 hover:bg-white/70"}`}>
            {s.label}{s.id === "legal" && <span className="ml-1.5 text-[11px] font-normal text-slate-500">demo focus</span>}
          </button>
        ))}
      </div>

      <ol className="mt-6 space-y-6">
        {parts.map((p) => (
          <li key={`${sector}-${p.id}`} className="card p-6">
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-[13px] font-semibold text-white">{p.id}</span>
              <div><h2 className="text-[16px]">{TITLES[p.id].replace(/^\d\.\s/, "")}</h2><p className="text-[12.5px] text-slate-500">{p.lead}</p></div>
            </div>

            {p.stats && (
              <dl className={`mt-4 grid gap-3 ${p.stats.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-4"}`}>
                {p.stats.map((st) => (
                  <div key={st.label} className="rounded-xl bg-tint/70 px-4 py-3">
                    <dt className="text-[12px] text-slate-600">{st.label}</dt>
                    <dd className="mt-0.5 text-[22px] font-semibold leading-tight tabular-nums text-ink">{st.value}</dd>
                    {st.hint && <div className="text-[11.5px] text-slate-500">{st.hint}</div>}
                  </div>
                ))}
              </dl>
            )}

            {p.bullets.length > 0 && (
              <ul className="mt-4 space-y-2.5 text-[14px] leading-relaxed text-slate-700">
                {p.bullets.map((b, i) => <li key={i}>{b.text}{b.source && <div><Source s={b.source} /></div>}</li>)}
              </ul>
            )}

            {p.rivals && (
              <div className="mt-5 grid gap-4 lg:grid-cols-2">
                {p.rivals.map((r) => (
                  <article key={r.id} className="rounded-2xl border bg-surface p-5 shadow-card">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-[15px]">{r.name}</h3>
                      <span className="pill pill-step">{r.kindLabel}</span>
                    </div>
                    <p className="mt-0.5 text-[11.5px] text-slate-500">{r.domain} · <span className="text-emerald-700">each line checked against its own page</span></p>

                    {r.strengths.length > 0 && (
                      <div className="mt-3">
                        <div className="eyebrow mb-1">Already does</div>
                        <ul className="list-disc space-y-1 pl-5 text-[13px] text-slate-700">{r.strengths.map((t) => <li key={t}>{t}</li>)}</ul>
                      </div>
                    )}
                    {r.gaps.length > 0 && (
                      <div className="mt-3">
                        <div className="eyebrow mb-1">Where it leaves a gap</div>
                        <ul className="space-y-2 text-[13px] text-slate-700">{r.gaps.map((g) => <li key={g.text}>{g.text}<div><Source s={g.source} /></div></li>)}</ul>
                      </div>
                    )}
                    <details className="mt-3">
                      <summary className="cursor-pointer text-[12.5px] font-medium text-accent-text">What it says about itself ({r.says.length})</summary>
                      <ul className="mt-2 space-y-2">
                        {r.says.map((s) => (
                          <li key={s.label + s.url} className="rounded-lg bg-slate-50 px-3 py-2 text-[12.5px]">
                            <div className="text-slate-500">{s.label}</div>
                            <div className="italic text-slate-700">&ldquo;{s.quote}&rdquo;</div>
                            <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-start gap-1 break-all text-[11.5px] text-cobalt hover:underline">{s.url}<ExternalIcon /></a>
                          </li>
                        ))}
                      </ul>
                    </details>
                  </article>
                ))}
              </div>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
