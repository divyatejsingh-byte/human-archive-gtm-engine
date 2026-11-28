"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_ASSUMPTIONS, fmtMoney, REGIONS, ringRadii, sizeMarket, SUSB_SOURCE, type SizingInput } from "@/lib/us-market-sizing";

/** Counts up (or down) smoothly to a new value. */
function useTween(target: number, ms = 600): number {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = performance.now(), a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      const e = 1 - Math.pow(1 - p, 3);
      const cur = a + (target - a) * e;
      from.current = cur; setV(cur);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

type Ring = "tam" | "sam" | "som";
const RING = {
  tam: { name: "US TAM", sub: "Everyone who could buy", fill: "fill-indigo-100", stroke: "stroke-indigo-600", text: "text-indigo-700", bar: "bg-indigo-600", soft: "bg-indigo-50 border-indigo-200" },
  sam: { name: "US SAM", sub: "The ones that fit your audience", fill: "fill-emerald-100", stroke: "stroke-emerald-600", text: "text-emerald-700", bar: "bg-emerald-600", soft: "bg-emerald-50 border-emerald-200" },
  som: { name: "12-18 Mo SOM", sub: "What you can realistically win", fill: "fill-orange-100", stroke: "stroke-orange-600", text: "text-orange-700", bar: "bg-orange-600", soft: "bg-orange-50 border-orange-200" },
} as const;

/**
 * US TAM / SAM / SOM card. The firm counts are US Census SUSB figures; the narrowing factors and win-rate maths are labelled modelled assumptions.
 * Pure and offline: it only reads the numbers it is given and the bundled Census table, so it makes no network or database calls.
 */
export default function MarketSizingCard({ input, onChange, notes = [] }: {
  input: SizingInput;
  /** Region / warehouse toggles on the card. When omitted the toggles are hidden (the caller owns those filters). */
  onChange?: (patch: { regions?: string[]; warehouse?: boolean }) => void;
  notes?: string[];
}) {
  const [acv, setAcv] = useState(DEFAULT_ASSUMPTIONS.acv);
  const [win, setWin] = useState(DEFAULT_ASSUMPTIONS.winRate * 100);
  const [cap, setCap] = useState(DEFAULT_ASSUMPTIONS.reachCapacity);
  const [hot, setHot] = useState<Ring | null>(null);

  const r = useMemo(() => sizeMarket(input, { acv, winRate: win / 100, reachCapacity: cap }), [input, acv, win, cap]);
  const radii = ringRadii(r.tam.firms, r.sam.firms, r.som.firms);
  const rt = useTween(radii.tam), rs = useTween(radii.sam), ro = useTween(radii.som);
  const tiers: Record<Ring, { firms: number; potential: number; rule: string; extra?: string }> = {
    tam: { ...r.tam, rule: "US employer firms with 20+ employees in your industries" },
    sam: { ...r.sam, rule: [`${input.minEmployees || 20}+ people`, input.minRevenueM > 0 ? `$${input.minRevenueM}M+ revenue` : "", input.regions.length ? input.regions.join(", ") : "all US", input.minOffices > 1 ? `${input.minOffices}+ offices` : "", input.warehouse ? "cloud data warehouse" : ""].filter(Boolean).join(" · ") },
    som: { ...r.som, rule: `${fmt(r.som.firms)} accounts you can work, about ${r.som.wins.toFixed(1)} expected wins`, extra: "Modeled hypothesis" },
  };
  const aFirms = { tam: useTween(r.tam.firms), sam: useTween(r.sam.firms), som: useTween(r.som.firms) };
  const aPot = { tam: useTween(r.tam.potential), sam: useTween(r.sam.potential), som: useTween(r.som.potential) };
  const pct = (a: number, b: number) => (b > 0 ? `${Math.max(0.1, (a / b) * 100).toFixed(a / b < 0.1 ? 1 : 0)}%` : "0%");
  const empty = r.tam.firms === 0;

  return (
    <section className="card p-6" aria-label="US market size">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[17px]">How big is your US market?</h2>
          <p className="mt-1 max-w-xl text-[13.5px] text-slate-600">It updates as you change your audience. Firm counts come from the US Census; the dollar figures use the contract value and win rate you can edit below.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
          <span className="pill pill-ok">Verified Census SUSB counts</span>
          <span className="pill pill-warn">Modeled ACV and win rate</span>
        </div>
      </div>

      {onChange && (
        <div className="mt-4 flex flex-wrap items-center gap-3 text-[13px]">
          <label className="flex items-center gap-2 text-slate-600">Where
            <select value={input.regions.length === 1 && REGIONS[input.regions[0]] ? input.regions[0] : input.regions.length ? "custom" : ""} onChange={(e) => onChange({ regions: e.target.value && e.target.value !== "custom" ? [e.target.value] : [] })} className="rounded-xl border bg-surface px-3 py-1.5 text-sm text-ink shadow-card">
              <option value="">All of the US</option>
              {Object.keys(REGIONS).map((n) => <option key={n} value={n}>{n}</option>)}
              {input.regions.length > 0 && !(input.regions.length === 1 && REGIONS[input.regions[0]]) && <option value="custom">{input.regions.join(", ")}</option>}
            </select>
          </label>
          <button type="button" onClick={() => onChange({ warehouse: !input.warehouse })} aria-pressed={input.warehouse} className={`rounded-full border px-3.5 py-1.5 transition ${input.warehouse ? "border-transparent bg-accent font-medium text-white shadow-card" : "bg-surface text-slate-700 hover:border-accent hover:bg-tint"}`}>{input.warehouse ? "✓ " : ""}Has a cloud data warehouse</button>
        </div>
      )}
      {notes.length > 0 && <p className="mt-3 text-[12.5px] text-amber-700">{notes.join(" ")}</p>}

      <div className="mt-6 grid items-center gap-8 md:grid-cols-[minmax(0,340px)_1fr]">
        {/* Nested circles: SOM inside SAM inside TAM */}
        <div className="mx-auto w-full max-w-[340px]">
          <svg viewBox="0 0 340 260" role="img" aria-label={`Nested circles: TAM ${fmt(r.tam.firms)} firms contains SAM ${fmt(r.sam.firms)} firms contains SOM ${fmt(r.som.firms)} accounts`} className="w-full">
            {(["tam", "sam", "som"] as Ring[]).map((k) => {
              const rad = k === "tam" ? rt : k === "sam" ? rs : ro;
              return (
                <circle key={k} cx="112" cy="130" r={rad} onMouseEnter={() => setHot(k)} onMouseLeave={() => setHot(null)} onClick={() => setHot(hot === k ? null : k)} tabIndex={0} onFocus={() => setHot(k)} onBlur={() => setHot(null)}
                  className={`${RING[k].fill} ${RING[k].stroke} cursor-pointer outline-none`} strokeWidth={hot === k ? 4 : 2} style={{ transition: "stroke-width 0.2s" }} fillOpacity={hot && hot !== k ? 0.55 : 0.9} />
              );
            })}
            {/* Labels sit outside the circles, joined by a line to the ring they name */}
            {([["tam", rt, -48, 36, "US TAM", aFirms.tam, "firms"], ["sam", rs, 0, 132, "US SAM", aFirms.sam, "firms"], ["som", ro, 48, 226, "12-18 Mo SOM", aFirms.som, "accounts"]] as [Ring, number, number, number, string, number, string][]).map(([k, rad, deg, ly, name, val, unit]) => {
              const x1 = 112 + rad * Math.cos((deg * Math.PI) / 180), y1 = 130 + rad * Math.sin((deg * Math.PI) / 180);
              return (
                <g key={k} pointerEvents="none" opacity={hot && hot !== k ? 0.5 : 1}>
                  <polyline points={`${x1},${y1} 226,${y1} 232,${ly - 4}`} fill="none" className={RING[k].stroke} strokeWidth="1" />
                  <circle cx={x1} cy={y1} r="3" className={RING[k].bar === "bg-indigo-600" ? "fill-indigo-600" : RING[k].bar === "bg-emerald-600" ? "fill-emerald-600" : "fill-orange-600"} />
                  <text x="236" y={ly - 4} className={`${k === "tam" ? "fill-indigo-700" : k === "sam" ? "fill-emerald-700" : "fill-orange-700"} text-[11px] font-semibold`}>{name}</text>
                  <text x="236" y={ly + 11} className="fill-slate-700 text-[11px]">{fmt(val)} {unit}</text>
                </g>
              );
            })}
          </svg>
          <p className="mt-1 text-center text-[11.5px] text-slate-500">Circle sizes are scaled so all three stay readable. Each one sits fully inside the larger one.</p>
        </div>

        {/* Three tiers */}
        <div className="space-y-3">
          {(["tam", "sam", "som"] as Ring[]).map((k) => (
            <button key={k} type="button" onMouseEnter={() => setHot(k)} onMouseLeave={() => setHot(null)} onClick={() => setHot(hot === k ? null : k)} aria-pressed={hot === k}
              className={`w-full rounded-2xl border p-4 text-left transition ${hot === k ? `${RING[k].soft} shadow-lift` : "bg-surface shadow-card hover:shadow-lift"}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <div><span className={`text-[13px] font-semibold ${RING[k].text}`}>{RING[k].name}</span> <span className="text-[12px] text-slate-500">{RING[k].sub}</span></div>
                {tiers[k].extra && <span className="pill pill-warn">{tiers[k].extra}</span>}
              </div>
              <div className="mt-1.5 flex flex-wrap items-end gap-x-8 gap-y-1">
                <div><div className="text-[26px] font-semibold leading-none tracking-tight text-ink tabular-nums">{empty ? "0" : fmt(aFirms[k])}</div><div className="mt-1 text-[11.5px] text-slate-500">{k === "som" ? "accounts to work" : "firms"}</div></div>
                <div><div className="text-[20px] font-semibold leading-none text-ink tabular-nums">{fmtMoney(aPot[k])}</div><div className="mt-1 text-[11.5px] text-slate-500">{k === "som" ? "expected yearly contracts" : "yearly contract potential"}</div></div>
              </div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200"><div className={`h-full rounded-full ${RING[k].bar}`} style={{ width: k === "tam" ? "100%" : pct(tiers[k].firms, r.tam.firms), transition: "width 0.6s" }} /></div>
              <div className="mt-2 text-[12px] text-slate-600">{tiers[k].rule}{k === "sam" && r.tam.firms > 0 ? ` · ${pct(r.sam.firms, r.tam.firms)} of the TAM` : ""}</div>
            </button>
          ))}
        </div>
      </div>

      <details className="mt-6 group rounded-2xl bg-slate-50 px-4 py-3">
        <summary className="flex cursor-pointer list-none items-center gap-2 text-[13.5px] font-medium text-ink [&::-webkit-details-marker]:hidden">
          <span aria-hidden className="flex h-5 w-5 items-center justify-center rounded-full border border-slate-400 text-[11px] text-slate-500">i</span>
          How this is calculated
        </summary>
        <div className="mt-4 space-y-5 text-[13px] text-slate-700">
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-2"><b className="font-semibold text-ink">1. Starting counts</b><span className="pill pill-ok">Verified Census SUSB 2021</span></div>
            <div className="overflow-x-auto rounded-xl border bg-surface">
              <table className="w-full min-w-[420px] text-left text-[12.5px]">
                <thead><tr className="border-b"><th className="px-3 py-2 font-medium">Industry (NAICS)</th><th className="font-medium">All US employer firms</th><th className="font-medium">20+ staff</th><th className="font-medium">50+</th><th className="pr-3 font-medium">100+</th></tr></thead>
                <tbody>{r.baseline.map((b) => <tr key={b.sector} className="border-b last:border-0"><td className="px-3 py-2">{b.label} ({b.sector})</td><td className="tabular-nums">{fmt(b.total)}</td><td className="tabular-nums">{fmt(b.atLeast20)}</td><td className="tabular-nums">{fmt(b.atLeast50)}</td><td className="pr-3 tabular-nums">{fmt(b.atLeast100)}</td></tr>)}
                  {!r.baseline.length && <tr><td className="px-3 py-3 text-slate-500" colSpan={5}>No industry selected yet.</td></tr>}</tbody>
              </table>
            </div>
            <p className="mt-2 text-[12px] text-slate-500">Source: <a className="text-cobalt hover:underline" href={SUSB_SOURCE.url} target="_blank" rel="noreferrer">{SUSB_SOURCE.name}</a>, employer firms by enterprise size. A &ldquo;firm&rdquo; here is a whole company, not one office.</p>
          </div>
          <div>
            <b className="font-semibold text-ink">2. Step by step</b>
            <ol className="mt-2 space-y-2">
              {r.steps.map((s, i) => (
                <li key={i} className="flex gap-3 rounded-xl border bg-surface px-3 py-2.5">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-700">{i + 1}</span>
                  <span className="min-w-0 flex-1"><span className="font-medium text-ink">{s.label}.</span> {s.detail}</span>
                  <span className="shrink-0 text-right"><span className="block font-semibold tabular-nums text-ink">{s.firmsAfter >= 100 ? fmt(s.firmsAfter) : s.firmsAfter.toFixed(1)}</span><span className={`pill ${s.kind === "census" ? "pill-ok" : "pill-warn"} !py-0 text-[10.5px]`}>{s.kind === "census" ? "Census" : "Modeled"}</span></span>
                </li>
              ))}
            </ol>
          </div>
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-2"><b className="font-semibold text-ink">3. Assumptions you can change</b><span className="pill pill-warn">Modeled hypothesis</span></div>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block text-[12.5px] text-slate-600">Contract value per year ($)<input type="number" min={10000} step={5000} value={acv} onChange={(e) => setAcv(Math.max(0, Number(e.target.value) || 0))} className="mt-1 w-full rounded-xl border px-3 py-2 text-sm text-ink" /></label>
              <label className="block text-[12.5px] text-slate-600">Accounts you can work (150 to 300)<input type="number" min={0} step={10} value={cap} onChange={(e) => setCap(Math.max(0, Number(e.target.value) || 0))} className="mt-1 w-full rounded-xl border px-3 py-2 text-sm text-ink" /></label>
              <label className="block text-[12.5px] text-slate-600">Win rate % (5 to 8)<input type="number" min={0} max={100} step={0.5} value={win} onChange={(e) => setWin(Math.min(100, Math.max(0, Number(e.target.value) || 0)))} className="mt-1 w-full rounded-xl border px-3 py-2 text-sm text-ink" /></label>
            </div>
            <p className="mt-2 text-[12px] text-slate-500">Dollar figures are firms times the contract value. The $1.71B figure for the US marketing-automation software market quoted in the team brief is a different, wider measure that we have not checked, so it is not used here.</p>
          </div>
        </div>
      </details>
    </section>
  );
}
