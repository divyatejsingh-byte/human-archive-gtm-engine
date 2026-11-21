"use client";

import { useState } from "react";
import type { Company } from "./page";
import { geoLabel, headcountText, inGeos, inHeadcount, inRevenue, money, revenueText, useIcp } from "./icp-context";

/* ------------------------------------------------------------------ */
/* Company logo with a graceful fallback                               */
/* ------------------------------------------------------------------ */

const TINTS = ["#E3D7FF", "#C8F2DC", "#FFF1A8", "#FFD8C2"];
const tintFor = (s: string) => TINTS[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % TINTS.length];

/** Tries the company's own favicon (requested straight from its site, no referrer); falls back to a tinted initial. */
export function CompanyAvatar({ name, domain, size = 28 }: { name: string; domain?: string | null; size?: number }) {
  const [bad, setBad] = useState(false);
  const initial = name.trim()[0]?.toUpperCase() ?? "?";
  const box = { width: size, height: size, borderRadius: size * 0.3 };
  if (domain && !bad)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={`https://${domain}/favicon.ico`} alt="" referrerPolicy="no-referrer" loading="lazy" onError={() => setBad(true)}
        style={{ ...box, background: "#fff", objectFit: "contain", padding: size * 0.12 }} className="shrink-0 border" />
    );
  return (
    <span style={{ ...box, background: tintFor(name), fontSize: size * 0.46 }} className="flex shrink-0 items-center justify-center font-display font-semibold text-ink" aria-hidden="true">{initial}</span>
  );
}

/* ------------------------------------------------------------------ */
/* Fit gauge + checklist                                               */
/* ------------------------------------------------------------------ */

export function FitGauge({ score, threshold = 70, qualified, size = 92 }: { score: number | null; threshold?: number; qualified?: boolean; size?: number }) {
  const r = size / 2 - 8;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, score ?? 0)) / 100;
  // "qualified" comes from the server (score AND no automatic rejection); fall back to the score alone.
  const ok = qualified ?? (score != null && score >= threshold);
  const ruledOut = score != null && !ok && score >= threshold;
  const color = score == null ? "#D6D0C5" : ok ? "#17794F" : ruledOut ? "#B83A22" : score >= threshold - 20 ? "#C98A04" : "#B83A22";
  return (
    <div className="flex items-center gap-3">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Fit score ${score ?? "unknown"} out of 100`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#EFEBE4" strokeWidth="9" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round"
          strokeDasharray={`${c * pct} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        <text x="50%" y="50%" textAnchor="middle" dominantBaseline="central" fontSize={size * 0.3} fontWeight="600" fill="#17140F" fontFamily="var(--font-display)">{score ?? "–"}</text>
      </svg>
      <div className="text-xs leading-snug text-slate-600">
        <div className="text-sm font-semibold text-ink">{score == null ? "Not scored yet" : ok ? "Good fit" : "Not a fit"}</div>
        <div>Fit score out of 100</div>
        <div className="text-meta">{ruledOut ? "Ruled out by a rule below" : `Needs ${threshold} or more`}</div>
      </div>
    </div>
  );
}

type State = "yes" | "no" | "unknown" | "info" | "none";
const ICONS: Record<State, { bg: string; fg: string; glyph: string }> = {
  yes: { bg: "#C8F2DC", fg: "#17794F", glyph: "✓" },
  no: { bg: "#FFD8C2", fg: "#B83A22", glyph: "✕" },
  unknown: { bg: "#FFF1A8", fg: "#946400", glyph: "?" },
  info: { bg: "#C8F2DC", fg: "#17794F", glyph: "✓" },
  none: { bg: "#EFEBE4", fg: "#6F695F", glyph: "–" },
};
function Row({ state, label, detail }: { state: State; label: string; detail: string }) {
  const i = ICONS[state];
  return (
    // Label and detail each get a fixed share of the row and wrap inside it, so a long detail can never squeeze the label or overlap it.
    <li className="flex items-start gap-3 py-2">
      <span style={{ background: i.bg, color: i.fg }} className="mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold">{i.glyph}</span>
      <span className="min-w-0 basis-[52%] text-[13px] font-medium leading-snug text-ink [overflow-wrap:break-word]">{label}</span>
      <span className="min-w-0 flex-1 text-right text-xs leading-snug text-slate-600 [overflow-wrap:anywhere]">{detail}</span>
    </li>
  );
}

/** The ICP as a plain checklist: each requirement gets a tick, a cross, or a question mark. Every requirement is read from the saved ICP. */
export function FitChecklist({ c }: { c: Company }) {
  const { criteria: k, industries } = useIcp();
  const core = industries.map((i) => i.key);
  const industry: State = c.vertical && core.includes(c.vertical) ? "yes" : c.analyzedAt ? "no" : "unknown";
  const us: State = c.hqCountry == null ? "unknown" : inGeos(c.hqCountry, k) ? "yes" : "no";
  const emp: State = c.employeeCount == null ? "unknown" : inHeadcount(c.employeeCount, k) ? "yes" : "no";
  const rev: State = c.revenueUsdM == null ? "unknown" : inRevenue(c.revenueUsdM, k) ? "yes" : "no";
  return (
    <ul className="divide-y">
      <Row state={industry} label={industries.map((i) => i.label).join(", ") || "Target industry"} detail={c.vertical && core.includes(c.vertical) ? c.vertical : c.analyzedAt ? "Not in these industries" : "Not checked yet"} />
      <Row state={us} label={`Based in ${k.target_geographies.map(geoLabel).join(" or ")}`} detail={c.hqCountry == null ? "Not found" : c.hqCountry === "US" ? "United States" : c.hqCountry} />
      <Row state={emp} label={headcountText(k)} detail={c.employeeCount == null ? "Not found" : c.employeeCount.toLocaleString("en-US")} />
      <Row state={rev} label={revenueText(k)} detail={c.revenueUsdM == null ? "Not stated (unverified)" : `$${Math.round(c.revenueUsdM)}M${c.revenueBasis === "estimated" ? " (estimate)" : ""}`} />
      <Row state={c.hasDataWarehouse === "yes" ? "info" : "none"} label="Has a data warehouse (bonus, not required)" detail={c.hasDataWarehouse === "yes" ? c.dataWarehouseNote || "Detected" : "No signal found"} />
    </ul>
  );
}

/* ------------------------------------------------------------------ */
/* "Who fits" map: employees vs revenue with the target zone shaded    */
/* ------------------------------------------------------------------ */

const MW = 560, MH = 330, MP = { l: 58, r: 20, t: 16, b: 74 };
const lx = (e: number) => MP.l + (Math.log10(Math.max(e, 10) / 10) / Math.log10(500)) * (MW - MP.l - MP.r); // 10 .. 5000 employees
const ly = (r: number) => MP.t + (1 - Math.log10(Math.max(r, 1)) / 3) * (MH - MP.t - MP.b); // $1M .. $1000M

export function IcpMap({ companies, onOpen }: { companies: Company[]; onOpen: (id: string) => void }) {
  const { criteria: k } = useIcp();
  // The shaded zone follows the saved ICP bounds (clamped to the chart: 10 to 5,000 employees, $1M to $1B).
  const zoneLoE = Math.min(Math.max(k.min_employees, 10), 5000), zoneHiE = k.max_employees > 0 ? Math.min(k.max_employees, 5000) : 5000;
  const zoneLoR = Math.min(Math.max(k.min_revenue_usd_m, 1), 1000), zoneHiR = k.max_revenue_usd_m > 0 ? Math.min(k.max_revenue_usd_m, 1000) : 1000;
  const known = companies.filter((c) => c.employeeCount != null && c.revenueUsdM != null);
  const noRev = companies.filter((c) => c.employeeCount != null && c.revenueUsdM == null);
  const noData = companies.filter((c) => c.employeeCount == null && c.analyzedAt).length;
  const stripY = MH - 30;
  const pts = [
    ...known.map((c) => ({ c, cx: lx(c.employeeCount!), cy: ly(c.revenueUsdM!), hollow: false })),
    ...noRev.map((c) => ({ c, cx: lx(c.employeeCount!), cy: stripY + 2, hollow: true })),
  ];
  // Push labels of nearby dots apart vertically so none overlap.
  const labelY = new Map<string, number>();
  {
    let lastY = -99, lastX = -999;
    for (const p of [...pts].sort((a, b) => a.cy - b.cy || a.cx - b.cx)) {
      let y = p.cy + 4;
      if (Math.abs(p.cx - lastX) < 190 && y - lastY < 14) y = lastY + 14;
      labelY.set(p.c.id, y);
      lastY = y;
      lastX = p.cx;
    }
  }
  const fit = (c: Company) => c.shortlistStatus === "shortlisted";
  const dot = (c: Company, cx: number, cy: number, hollow?: boolean) => (
    <g key={c.id} onClick={() => onOpen(c.id)} style={{ cursor: "pointer" }}>
      <title>{`${c.name}\n${c.employeeCount?.toLocaleString("en-US") ?? "?"} employees · ${c.revenueUsdM != null ? "$" + Math.round(c.revenueUsdM) + "M" : "revenue not stated"}\n${fit(c) ? "Good fit" : "Not a fit"}${c.hasDataWarehouse === "yes" ? " · has a data warehouse" : ""}`}</title>
      {c.hasDataWarehouse === "yes" && <circle cx={cx} cy={cy} r={14} fill="none" stroke="#17794F" strokeWidth="2.5" />}
      <circle cx={cx} cy={cy} r={9} fill={hollow ? "#fff" : fit(c) ? "#1D3CE0" : "#A9A297"} stroke={hollow ? (fit(c) ? "#1D3CE0" : "#A9A297") : "#fff"} strokeWidth={hollow ? 2 : 1.5} strokeDasharray={hollow ? "3 2" : undefined} />
    </g>
  );
  return (
    <div>
      <svg viewBox={`0 0 ${MW} ${MH}`} className="h-auto w-full" role="img" aria-label="Companies plotted by employees and revenue, with the target zone shaded">
        <rect x={lx(zoneLoE)} y={ly(zoneHiR)} width={Math.max(4, lx(zoneHiE) - lx(zoneLoE))} height={Math.max(4, ly(zoneLoR) - ly(zoneHiR))} rx="8" fill="#F3EEFF" stroke="#D2C2FF" strokeDasharray="5 4" />
        <text x={lx(zoneLoE) + 10} y={ly(zoneHiR) + 17} fontSize="11.5" fontWeight="600" fill="#1D3CE0">{`Target zone: ${k.min_employees}${k.max_employees > 0 ? `-${k.max_employees}` : "+"} employees, ${k.max_revenue_usd_m > 0 ? `${money(k.min_revenue_usd_m)}-${money(k.max_revenue_usd_m)}` : `over ${money(k.min_revenue_usd_m)}`}`}</text>
        {[10, 50, 100, 500, 1000, 5000].map((e) => (
          <g key={e}><line x1={lx(e)} x2={lx(e)} y1={ly(1000)} y2={ly(1)} stroke="#E4DFD7" /><text x={lx(e)} y={ly(1) + 15} fontSize="10.5" fill="#6F695F" textAnchor="middle">{e.toLocaleString("en-US")}</text></g>
        ))}
        {[1, 5, 20, 100, 500, 1000].map((r) => (
          <g key={r}><line x1={lx(10)} x2={lx(5000)} y1={ly(r)} y2={ly(r)} stroke="#E4DFD7" /><text x={MP.l - 8} y={ly(r) + 3.5} fontSize="10.5" fill="#6F695F" textAnchor="end">${r >= 1000 ? "1B" : r + "M"}</text></g>
        ))}
        <text x={(lx(10) + lx(5000)) / 2} y={ly(1) + 32} fontSize="11.5" fill="#3D3932" textAnchor="middle">Number of employees →</text>
        <text transform={`translate(13 ${(ly(1000) + ly(1)) / 2}) rotate(-90)`} fontSize="11.5" fill="#3D3932" textAnchor="middle">Yearly revenue →</text>

        {/* revenue not stated: shown in a strip so nothing is hidden */}
        <rect x={lx(10)} y={stripY - 16} width={lx(5000) - lx(10)} height={30} rx="8" fill="#FAF8F4" stroke="#E4DFD7" strokeDasharray="3 3" />
        <text x={lx(10) + 8} y={stripY - 4} fontSize="10" fill="#6F695F">Revenue not stated</text>

        {pts.map((p) => dot(p.c, p.cx, p.cy, p.hollow))}
        {/* labels in a second pass, nudged apart, with a halo so they stay readable over dots and the shaded zone */}
        {pts.map((p) => (
          <text key={p.c.id} x={p.cx + 18} y={labelY.get(p.c.id)} fontSize="11" fill="#3D3932" stroke="#FAF8F4" strokeWidth="3.5" paintOrder="stroke" style={{ pointerEvents: "none" }}>
            {p.c.name.length > 22 ? p.c.name.slice(0, 21) + "…" : p.c.name}
          </text>
        ))}
      </svg>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-slate-600">
        <span className="flex items-center gap-1.5"><i className="inline-block h-3 w-3 rounded-full bg-cobalt" /> Good fit</span>
        <span className="flex items-center gap-1.5"><i className="inline-block h-3 w-3 rounded-full" style={{ background: "#A9A297" }} /> Not a fit</span>
        <span className="flex items-center gap-1.5"><i className="inline-block h-3.5 w-3.5 rounded-full border-2" style={{ borderColor: "#17794F" }} /> Has a data warehouse</span>
        <span className="flex items-center gap-1.5"><i className="inline-block h-3 w-3 rounded-full border-2 border-dashed border-slate-400 bg-white" /> Revenue unknown</span>
        {noData > 0 && <span className="text-meta">{noData} not shown (no employee count found)</span>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Data-warehouse donut                                                */
/* ------------------------------------------------------------------ */

export function DwDonut({ companies }: { companies: Company[] }) {
  const done = companies.filter((c) => c.analyzedAt);
  const yes = done.filter((c) => c.hasDataWarehouse === "yes").length;
  const total = done.length;
  const r = 46, c = 2 * Math.PI * r;
  const share = total ? yes / total : 0;
  return (
    <div className="flex items-center gap-5">
      <svg width="124" height="124" viewBox="0 0 124 124" role="img" aria-label={`${yes} of ${total} companies have a data warehouse`}>
        <circle cx="62" cy="62" r={r} fill="none" stroke="#EFEBE4" strokeWidth="16" />
        <circle cx="62" cy="62" r={r} fill="none" stroke="#17794F" strokeWidth="16" strokeDasharray={`${c * share} ${c}`} transform="rotate(-90 62 62)" />
        <text x="62" y="58" textAnchor="middle" fontSize="26" fontWeight="600" fill="#17140F" fontFamily="var(--font-display)">{yes}/{total}</text>
        <text x="62" y="76" textAnchor="middle" fontSize="10.5" fill="#6F695F">have one</text>
      </svg>
      <div className="space-y-2 text-[13px] text-slate-700">
        <div className="flex items-center gap-2"><i className="inline-block h-3 w-3 rounded-full" style={{ background: "#17794F" }} /> Data warehouse found <b className="text-ink">{yes}</b></div>
        <div className="flex items-center gap-2"><i className="inline-block h-3 w-3 rounded-full" style={{ background: "#EFEBE4", border: "1px solid #D6D0C5" }} /> No signal found <b className="text-ink">{total - yes}</b></div>
        <p className="max-w-[210px] text-xs leading-snug text-meta">A highlight only. It never decides whether a company is a good fit.</p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Illustrations (original artwork in Sortment's tints)                */
/* ------------------------------------------------------------------ */

/** Hero art: companies flow into a reviewed email. */
export function FlowIllustration() {
  const card = (x: number, y: number, tint: string, w: number) => (
    <g transform={`translate(${x} ${y})`}>
      <rect width="168" height="62" rx="14" fill="#fff" stroke="#E4DFD7" />
      <circle cx="30" cy="31" r="14" fill={tint} />
      <rect x="54" y="19" width={w} height="8" rx="4" fill="#17140F" opacity=".85" />
      <rect x="54" y="35" width="68" height="7" rx="3.5" fill="#D6D0C5" />
    </g>
  );
  return (
    <svg viewBox="0 0 520 380" className="h-auto w-full" role="img" aria-label="Companies are found, scored, and turned into emails you approve">
      <rect x="6" y="6" width="508" height="368" rx="28" fill="#EFEBE4" />
      <circle cx="430" cy="70" r="70" fill="#E3D7FF" opacity=".7" />
      <circle cx="452" cy="326" r="54" fill="#FFD8C2" opacity=".6" />
      {card(36, 52, "#E3D7FF", 84)}
      {card(36, 140, "#C8F2DC", 70)}
      {card(36, 228, "#FFF1A8", 92)}
      {/* score badges */}
      {[[208, 69, "92"], [208, 157, "88"], [208, 245, "41"]].map(([x, y, v], i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          <circle r="17" fill={i === 2 ? "#FFD8C2" : "#C8F2DC"} />
          <text y="5" textAnchor="middle" fontSize="13" fontWeight="700" fill={i === 2 ? "#B83A22" : "#17794F"}>{v}</text>
        </g>
      ))}
      {/* arrows */}
      <path d="M232 83 C 290 83, 300 150, 346 168" fill="none" stroke="#17140F" strokeWidth="2" strokeDasharray="5 5" />
      <path d="M232 171 C 290 171, 310 176, 346 178" fill="none" stroke="#17140F" strokeWidth="2" strokeDasharray="5 5" />
      <path d="M232 259 C 270 259, 300 250, 318 240" fill="none" stroke="#A9A297" strokeWidth="2" strokeDasharray="2 6" strokeLinecap="round" />
      <text x="322" y="252" fontSize="11" fill="#6F695F">skipped</text>
      {/* the email */}
      <g transform="translate(346 112)">
        <rect width="150" height="132" rx="16" fill="#fff" stroke="#17140F" strokeWidth="1.5" />
        <rect x="16" y="20" width="60" height="8" rx="4" fill="#17140F" />
        <rect x="16" y="40" width="118" height="6" rx="3" fill="#D6D0C5" />
        <rect x="16" y="54" width="104" height="6" rx="3" fill="#D6D0C5" />
        <rect x="16" y="68" width="112" height="6" rx="3" fill="#D6D0C5" />
        <rect x="16" y="82" width="70" height="6" rx="3" fill="#D6D0C5" />
        <rect x="16" y="102" width="74" height="18" rx="9" fill="#17140F" />
        <text x="53" y="115" textAnchor="middle" fontSize="9.5" fontWeight="600" fill="#fff">Approve</text>
        <g transform="translate(136 6)"><circle r="16" fill="#17794F" /><path d="M-7 0l5 5 9-10" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></g>
      </g>
      <text x="36" y="344" fontSize="11.5" fill="#6F695F">Found → scored → email drafted → you approve</text>
    </svg>
  );
}

export function StepArt({ n }: { n: 1 | 2 | 3 }) {
  return (
    <svg width="84" height="84" viewBox="0 0 84 84" fill="none" aria-hidden="true">
      {n === 1 && (
        <>
          <rect x="8" y="12" width="46" height="12" rx="6" fill="#fff" /><rect x="8" y="30" width="46" height="12" rx="6" fill="#fff" /><rect x="8" y="48" width="46" height="12" rx="6" fill="#fff" />
          <circle cx="54" cy="46" r="15" fill="#fff" stroke="#17140F" strokeWidth="3" /><path d="M65 57l11 11" stroke="#17140F" strokeWidth="4" strokeLinecap="round" />
          <circle cx="54" cy="46" r="5" fill="#1D3CE0" />
        </>
      )}
      {n === 2 && (
        <>
          <rect x="8" y="18" width="68" height="48" rx="8" fill="#fff" stroke="#17140F" strokeWidth="3" />
          <path d="M10 22l32 24 32-24" stroke="#17140F" strokeWidth="3" strokeLinejoin="round" />
          <circle cx="66" cy="22" r="9" fill="#1D3CE0" /><path d="M62 22l3 3 5-6" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {n === 3 && (
        <>
          <path d="M42 8l28 10v20c0 18-12 31-28 38C26 69 14 56 14 38V18L42 8z" fill="#fff" stroke="#17140F" strokeWidth="3" strokeLinejoin="round" />
          <path d="M29 40l9 9 17-19" stroke="#17794F" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}

export function EmptyArt({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <svg width="150" height="112" viewBox="0 0 150 112" fill="none" aria-hidden="true">
        <ellipse cx="75" cy="98" rx="56" ry="8" fill="#EFEBE4" />
        <path d="M24 56l14-30h74l14 30v34a6 6 0 01-6 6H30a6 6 0 01-6-6V56z" fill="#fff" stroke="#17140F" strokeWidth="3" strokeLinejoin="round" />
        <path d="M24 56h34l6 12h22l6-12h34" stroke="#17140F" strokeWidth="3" strokeLinejoin="round" />
        <circle cx="118" cy="22" r="10" fill="#E3D7FF" /><circle cx="36" cy="18" r="6" fill="#FFD8C2" /><circle cx="104" cy="10" r="4" fill="#C8F2DC" />
      </svg>
      <div className="mt-3 font-display text-lg font-semibold text-ink">{title}</div>
      <p className="mt-1 max-w-xs text-sm text-slate-600">{hint}</p>
    </div>
  );
}
