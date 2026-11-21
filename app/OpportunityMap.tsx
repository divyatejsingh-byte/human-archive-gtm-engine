"use client";

import { useMemo, useState } from "react";
import { CompetitorLite, computeMap, FIT_FACTORS, NicheResult } from "../config/industry-map";

const TIER = {
  open: { label: "Open", color: "#17794F", pill: "pill-ok", desc: "High fit, little competition" },
  contested: { label: "Contested", color: "#C98A04", pill: "pill-warn", desc: "Specialists exist, gaps remain" },
  crowded: { label: "Crowded", color: "#B83A22", pill: "pill-bad", desc: "Competitors already concentrate here" },
} as const;

/* ---- Opportunity matrix (fit vs competitor presence) ---- */
const W = 640, H = 390, PAD = { l: 52, r: 18, t: 18, b: 48 };
const FIT_MIN = 20;
const px = (c: number) => PAD.l + (c / 100) * (W - PAD.l - PAD.r);
const py = (f: number) => PAD.t + (1 - (Math.max(f, FIT_MIN) - FIT_MIN) / (100 - FIT_MIN)) * (H - PAD.t - PAD.b);

function Matrix({ niches, selected, onSelect }: { niches: NicheResult[]; selected: string; onSelect: (k: string) => void }) {
  // Niches with identical coordinates are spread horizontally so every bubble stays clickable.
  const offsets = new Map<string, number>();
  const groups = new Map<string, NicheResult[]>();
  for (const n of niches) {
    const k = `${n.competition}|${n.fitScore}`;
    groups.set(k, [...(groups.get(k) ?? []), n]);
  }
  for (const g of groups.values()) g.forEach((n, i) => offsets.set(n.key, (i - (g.length - 1) / 2) * 23));

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Opportunity matrix: Fit for Sortment versus competitor presence by industry">
      {/* entry zone */}
      <rect x={px(0)} y={py(100)} width={px(50) - px(0)} height={py(60) - py(100)} rx="6" fill="#F3EEFF" stroke="#D2C2FF" strokeDasharray="4 3" />
      <text x={px(0) + 8} y={py(100) + 15} fontSize="11" fontWeight="600" fill="#1D3CE0">Sortment entry zone</text>
      {/* grid */}
      {[0, 25, 50, 75, 100].map((c) => (
        <g key={`x${c}`}>
          <line x1={px(c)} x2={px(c)} y1={py(100)} y2={py(FIT_MIN)} stroke="#E4DFD7" />
          <text x={px(c)} y={H - PAD.b + 16} fontSize="10" fill="#6F695F" textAnchor="middle">{c}%</text>
        </g>
      ))}
      {[20, 40, 60, 80, 100].map((f) => (
        <g key={`y${f}`}>
          <line x1={px(0)} x2={px(100)} y1={py(f)} y2={py(f)} stroke="#E4DFD7" />
          <text x={PAD.l - 8} y={py(f) + 3} fontSize="10" fill="#6F695F" textAnchor="end">{f}</text>
        </g>
      ))}
      <text x={(px(0) + px(100)) / 2} y={H - 8} fontSize="11" fill="#3D3932" textAnchor="middle">Competitor presence in this industry (computed from tracked competitors) →</text>
      <text transform={`translate(13 ${(py(100) + py(FIT_MIN)) / 2}) rotate(-90)`} fontSize="11" fill="#3D3932" textAnchor="middle">Fit for Sortment →</text>
      {/* bubbles */}
      {niches.map((n) => {
        const cx = px(n.competition) + (offsets.get(n.key) ?? 0);
        const cy = py(n.fitScore);
        const sel = n.key === selected;
        return (
          <g key={n.key} onClick={() => onSelect(n.key)} style={{ cursor: "pointer" }}>
            <title>{`#${n.rank} ${n.label}\nOpportunity ${n.opportunity} · fit ${n.fitScore} · competition ${n.competition}%`}</title>
            <circle cx={cx} cy={cy} r={sel ? 13 : 10.5} fill={TIER[n.tier].color} fillOpacity={sel ? 1 : 0.88} stroke={sel ? "#1D3CE0" : "#fff"} strokeWidth={sel ? 3 : 1.5} />
            <text x={cx} y={cy + 3.5} fontSize="10" fontWeight="700" fill="#fff" textAnchor="middle" pointerEvents="none">{n.rank}</text>
          </g>
        );
      })}
    </svg>
  );
}

export interface SectorStatus { status: string; total: number; done: number; companyCount: number; goodFitCount: number }

export default function OpportunityMap({ competitors, onFilterVertical, searches, onFindSector, onOpenSector }: {
  competitors: CompetitorLite[];
  onFilterVertical?: (label: string, keys: string[]) => void;
  /** Industry searches by industry key. A searched industry opens its saved results; others open the search dialog. */
  searches?: Record<string, SectorStatus>;
  onFindSector?: (key: string, label: string) => void;
  onOpenSector?: (key: string) => void;
}) {
  const niches = useMemo(() => computeMap(competitors), [competitors]);
  const withSectors = competitors.filter((c) => c.sectorsServed.length > 0).length;
  const [sel, setSel] = useState<string>("");
  const cur = niches.find((n) => n.key === sel) ?? niches[0];
  const open = niches.filter((n) => n.tier === "open");
  const untapped = niches.filter((n) => n.present.length === 0 && n.fitScore >= 60);

  return (
    <section className="card p-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="max-w-3xl">
          <h3 className="text-base font-semibold text-ink">Where Sortment can enter: industry opportunity map</h3>
          <p className="mt-1 text-xs leading-relaxed text-meta">
            <b className="text-slate-700">Competitor presence</b> is computed live from the sectors each tracked competitor serves (it updates when a sync refreshes those tags).{" "}
            <b className="text-slate-700">Fit for Sortment</b> is an analyst rubric (recurring volume, multi-location complexity, lean teams, data fragmentation) and is a hypothesis you can edit in <code>config/industry-map.ts</code>.{" "}
            <b className="text-slate-700">Opportunity</b> = fit × (1 − presence).{" "}
            <span className="text-amber-600">Caution: &quot;open&quot; means none of the {competitors.length} tracked competitors serve it. Every industry also has its own vertical-software vendors that aren&apos;t tracked here, so validate before committing.</span>
          </p>
        </div>
        <div className="ml-auto flex flex-wrap gap-2 text-xs">
          {(Object.keys(TIER) as (keyof typeof TIER)[]).map((t) => (
            <span key={t} className={`pill ${TIER[t].pill}`} title={TIER[t].desc}>{TIER[t].label} · {niches.filter((n) => n.tier === t).length}</span>
          ))}
        </div>
      </div>

      {withSectors === 0 && (
        <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-700">
          <b>No competitor data yet.</b> Until the competitors are refreshed (scraped), every industry looks &quot;open&quot; only because nothing is known about who serves it. Don&apos;t read this chart as real until then.
        </div>
      )}
      <div className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-sm text-slate-700">
        <b className="text-cobalt">{open.length} open industries</b> out of {niches.length}; {untapped.length} have <b>no tracked competitor at all</b>:{" "}
        {untapped.slice(0, 6).map((n) => n.label.replace(/ \(.*\)/, "")).join(", ")}{untapped.length > 6 ? ` +${untapped.length - 6} more` : ""}.
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.25fr_1fr]">
        <div className="rounded-2xl border bg-white p-2">
          <Matrix niches={niches} selected={cur.key} onSelect={setSel} />
        </div>
        <div className="max-h-[400px] space-y-1 overflow-auto pr-1">
          {niches.map((n) => (
            <button key={n.key} onClick={() => setSel(n.key)}
              className={`flex w-full items-center gap-2.5 rounded-md border px-2 py-1.5 text-left transition-colors ${n.key === cur.key ? "border-indigo-200 bg-indigo-50" : "border-transparent hover:bg-slate-50"}`}>
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white" style={{ background: TIER[n.tier].color }}>{n.rank}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-medium text-ink">{n.label}</span>
                <span className="mt-1 flex items-center gap-2">
                  <span className="h-1.5 flex-1 rounded bg-slate-100"><span className="block h-1.5 rounded" style={{ width: `${n.opportunity}%`, background: TIER[n.tier].color }} /></span>
                  <span className="w-6 text-right text-[11px] font-semibold tabular-nums text-slate-700">{n.opportunity}</span>
                </span>
              </span>
              <span className="w-[74px] shrink-0 text-right text-[11px] text-meta">{n.present.length === 0 ? "no competitors" : `${n.present.length} competitor${n.present.length === 1 ? "" : "s"}`}{searches?.[n.key] && <span className="block text-[10px] font-semibold text-emerald-600">searched</span>}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Selected industry */}
      <div className="mt-4 grid gap-4 rounded-lg border bg-slate-50 p-4 lg:grid-cols-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold text-white" style={{ background: TIER[cur.tier].color }}>{cur.rank}</span>
            <h4 className="text-sm font-semibold text-ink">{cur.label}</h4>
            <span className={`pill ${TIER[cur.tier].pill}`}>{TIER[cur.tier].label}</span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-700">{cur.why}</p>
          <div className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-meta">Stack Sortment sits on (zero migration)</div>
          <div className="mt-1 flex flex-wrap gap-1">{cur.stack.map((s) => <span key={s} className="pill pill-neutral text-[11px]">{s}</span>)}</div>
          {cur.verticalKeys.length > 0 && onFilterVertical && (
            <button onClick={() => onFilterVertical(cur.label, cur.verticalKeys)} className="btn-primary mt-3 px-3 py-1.5 text-xs">Filter leads in this industry →</button>
          )}
        </div>
        <div>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[["Opportunity", cur.opportunity, TIER[cur.tier].color], ["Fit for Sortment", cur.fitScore, "#1D3CE0"], ["Competition", cur.competition, "#6F695F"]].map(([l, v, c]) => (
              <div key={String(l)} className="rounded-md border bg-white p-2"><div className="text-xl font-semibold tabular-nums" style={{ color: String(c) }}>{v}</div><div className="text-[11px] text-meta">{l}</div></div>
            ))}
          </div>
          <div className="mt-3 space-y-1.5">
            {FIT_FACTORS.map((f, i) => (
              <div key={f.key} title={f.hint}>
                <div className="flex justify-between gap-3 text-[11px] text-slate-600"><span className="min-w-0 break-words">{f.label}</span><span className="tabular-nums">{cur.fit[i]}/5</span></div>
                <div className="h-1.5 rounded bg-slate-200"><div className="h-1.5 rounded bg-ink" style={{ width: `${(cur.fit[i] / 5) * 100}%` }} /></div>
              </div>
            ))}
          </div>
        </div>
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wide text-meta">Tracked competitors here</div>
          {cur.present.length === 0 ? (
            <p className="mt-1 rounded-md border border-emerald-200 bg-emerald-50 p-2 text-xs text-emerald-600">None of the {competitors.length} tracked competitors lists this industry among the sectors it serves.</p>
          ) : (
            <ul className="mt-1 space-y-1">
              {cur.present.map((p) => (
                <li key={p.name} className="flex items-center justify-between gap-2 rounded-md border bg-white px-2 py-1 text-xs">
                  <span className="font-medium text-ink">{p.name}</span>
                  <span className={`pill text-[11px] ${p.primary ? "pill-brand" : "pill-neutral"}`} title={p.primary ? "Primary focus" : "Side coverage"}>{p.tag}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Find companies in this industry (on demand: nothing runs until you click) */}
      {onFindSector && onOpenSector && (() => {
        const s = searches?.[cur.key];
        return (
          <div className="mt-3 flex flex-wrap items-center gap-4 rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
            <div className="min-w-0 flex-1">
              <div className="font-display text-lg font-semibold text-ink">Find companies in {cur.label.replace(/ \(.*\)/, "")}</div>
              <p className="mt-0.5 text-[13px] text-slate-600">
                {!s && "Search the web for companies in this industry and score them against your ICP. It only runs when you click, and you can edit the ICP first."}
                {s?.status === "running" && `Searching now: ${s.done} of ${s.total || "…"} checked.`}
                {s?.status === "done" && `Already searched: ${s.companyCount} companies found, ${s.goodFitCount} good fit. Opening goes straight to the saved results, with no new search.`}
                {s?.status === "failed" && "The last search stopped part-way. Open it to continue."}
              </p>
            </div>
            {!s
              ? <button onClick={() => onFindSector(cur.key, cur.label)} className="btn-primary px-5 py-2.5 text-sm">Find companies in this industry</button>
              : <button onClick={() => onOpenSector(cur.key)} className="btn-primary px-5 py-2.5 text-sm">{s.status === "running" ? "Watch progress →" : `View ${s.companyCount} companies →`}</button>}
          </div>
        );
      })()}

      {/* Coverage grid */}
      <div className="mt-4">
        <h4 className="text-sm font-semibold text-ink">Who serves what <span className="font-normal text-slate-400">· empty columns are open ground</span></h4>
        <div className="mt-2 overflow-x-auto rounded-2xl border bg-white">
          <table className="min-w-full border-collapse text-xs">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 bg-white px-3 py-2 text-left font-medium text-meta">Competitor</th>
                {niches.map((n) => (
                  <th key={n.key} className="h-40 w-8 min-w-8 px-0 align-bottom" title={n.label}>
                    <div className="mx-auto whitespace-nowrap pb-2 text-[11px] font-medium text-slate-600 [writing-mode:vertical-rl] rotate-180">{n.label.replace(/ \(.*\)/, "")}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {competitors.map((c) => (
                <tr key={c.name} className="border-t">
                  <td className="sticky left-0 z-10 whitespace-nowrap bg-white px-3 py-1.5 font-medium text-ink">{c.name}</td>
                  {niches.map((n) => {
                    const hit = n.present.find((p) => p.name === c.name);
                    return (
                      <td key={n.key} className="text-center" title={hit ? `${c.name}: ${hit.tag}` : undefined}>
                        {hit && <span className={`inline-block h-3.5 w-3.5 rounded-full ${hit.primary ? "bg-ink" : "bg-indigo-200"}`} />}
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr className="border-t bg-slate-50">
                <td className="sticky left-0 z-10 bg-slate-50 px-3 py-1.5 font-semibold text-slate-700">Competitors present</td>
                {niches.map((n) => (
                  <td key={n.key} className="text-center">
                    {n.present.length === 0
                      ? <span className="inline-block rounded border border-emerald-200 bg-emerald-50 px-1 text-[10px] font-semibold text-emerald-600">open</span>
                      : <span className="font-semibold tabular-nums text-slate-700">{n.present.length}</span>}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-meta">
          <span className="flex items-center gap-1"><i className="inline-block h-3 w-3 rounded-full bg-ink" /> primary focus</span>
          <span className="flex items-center gap-1"><i className="inline-block h-3 w-3 rounded-full bg-indigo-200" /> side coverage</span>
          <span>Columns are ordered by opportunity rank.</span>
        </div>
      </div>
    </section>
  );
}
