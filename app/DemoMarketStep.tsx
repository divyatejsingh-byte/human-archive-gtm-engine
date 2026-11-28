"use client";
import { useMemo } from "react";
import type { Company } from "@/lib/ui-types";
import { buildDemoNarrative } from "@/lib/demo-market";

/** Demo Step 02: the four-part legal narrative, from static data only. Rival profiles are starter hypotheses and are labelled as such. */
export default function DemoMarketStep({ companies }: { companies: Company[] }) {
  const parts = useMemo(() => buildDemoNarrative(companies), [companies]);
  return (
    <div className="page">
      <div className="eyebrow">Step 02</div>
      <h1 className="page-title mt-1">Market &amp; Competitors</h1>
      <p className="page-lead">What is changing for mid-market law firms, who else sells to them, where those rivals fall short, and the opening for Sortment.</p>
      <div className="mt-5 inline-flex rounded-lg border p-0.5 text-[13px]"><span className="rounded-md bg-slate-100 px-3 py-1 font-medium text-ink">Legal</span></div>

      <ol className="mt-6 space-y-6">
        {parts.map((p) => (
          <li key={p.id} className="card p-5">
            <div className="flex items-baseline gap-2"><span className="font-mono text-[11px] text-slate-500">{String(p.id).padStart(2, "0")}</span><h2 className="text-[15px]">{p.title}</h2></div>
            <ul className="mt-3 space-y-2 text-[14px] leading-relaxed text-slate-700">{p.sentences.map((s, i) => <li key={i}>{s}</li>)}</ul>
            {p.basedOn.length > 0 && (
              <details className="mt-3">
                <summary className="cursor-pointer text-[12.5px] text-slate-500">Based on {p.basedOn.length} source{p.basedOn.length === 1 ? "" : "s"}</summary>
                <ul className="mt-2 space-y-1 text-[12.5px]">
                  {p.basedOn.map((b, i) => <li key={i} className="text-slate-600">{b.url ? <a href={b.url} target="_blank" rel="noreferrer" className="text-cobalt hover:underline">{b.label}</a> : b.label}{b.unverified && <span className="ml-2 pill pill-warn">not verified</span>}</li>)}
                </ul>
              </details>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
