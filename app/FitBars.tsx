"use client";

import type { Company } from "./page";
import { CompanyAvatar } from "./Visuals";

/** Fit score per company as bars, with a marker at the passing score. */
export default function FitBars({ companies, threshold = 70, onOpen }: { companies: Company[]; threshold?: number; onOpen: (id: string) => void }) {
  const rows = companies.filter((c) => c.icpScore != null).sort((a, b) => (b.icpScore ?? 0) - (a.icpScore ?? 0));
  if (!rows.length) return <p className="text-sm text-slate-600">No scores yet. Use &quot;Score, find contacts &amp; write emails&quot; above.</p>;
  return (
    <div className="space-y-2.5">
      {rows.map((c) => {
        const ok = c.shortlistStatus === "shortlisted";
        return (
          <button key={c.id} onClick={() => onOpen(c.id)} className="block w-full text-left" title={`${c.name}: ${c.icpScore} out of 100`}>
            <div className="flex items-center justify-between gap-2 text-[13px]">
              <span className="flex min-w-0 items-center gap-2"><CompanyAvatar name={c.name} domain={c.domain} size={20} /><span className="truncate font-medium text-ink">{c.name}</span></span>
              <span className="font-semibold tabular-nums" style={{ color: ok ? "#17794F" : "#B83A22" }}>{c.icpScore}</span>
            </div>
            <div className="relative mt-1 h-2 rounded-full bg-sand">
              <div className="h-2 rounded-full" style={{ width: `${c.icpScore}%`, background: ok ? "#17794F" : "#D9573B" }} />
              <div className="absolute -top-1 h-4 w-px bg-ink" style={{ left: `${threshold}%` }} />
            </div>
          </button>
        );
      })}
      <div className="flex items-center gap-2 pt-1 text-[11.5px] text-meta"><i className="inline-block h-3 w-px bg-ink" /> passing score ({threshold})</div>
    </div>
  );
}
