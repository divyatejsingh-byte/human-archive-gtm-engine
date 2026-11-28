"use client";
import { useMemo } from "react";
import type { Company } from "@/lib/ui-types";
import { buildDemoNarrative } from "@/lib/demo-market";

const TITLES: Record<number, string> = { 1: "Your market", 2: "Who else sells here", 3: "Where they fall short", 4: "Your opening" };

/** Demo Step 02: the four-part legal story, from static data only. Rival profiles are starter ideas and are labelled as such. */
export default function DemoMarketStep({ companies }: { companies: Company[] }) {
  const parts = useMemo(() => buildDemoNarrative(companies), [companies]);
  return (
    <div className="page">
      <div className="inline-flex rounded-full bg-slate-100 p-1 text-[13px]"><span className="rounded-full bg-surface px-4 py-1.5 font-semibold text-accent-text shadow-card">Legal</span></div>
      <ol className="mt-6 grid gap-5 md:grid-cols-2">
        {parts.map((p) => (
          <li key={p.id} className="card p-6">
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-[13px] font-semibold text-white">{p.id}</span>
              <h2 className="text-[16px]">{TITLES[p.id] ?? p.title}</h2>
            </div>
            <ul className="mt-4 space-y-2.5 text-[14px] leading-relaxed text-slate-700">{p.sentences.map((s, i) => <li key={i}>{s}</li>)}</ul>
            {p.basedOn.length > 0 && (
              <details className="mt-4">
                <summary className="cursor-pointer text-[12.5px] font-medium text-accent-text">Where this comes from ({p.basedOn.length})</summary>
                <ul className="mt-2 space-y-1.5 text-[12.5px]">
                  {p.basedOn.map((b, i) => (
                    <li key={i} className="text-slate-600">
                      {b.url ? <a href={b.url} target="_blank" rel="noreferrer" className="inline-flex items-start gap-1 text-cobalt hover:underline">{b.label}<svg className="mt-0.5 shrink-0" width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4.5 2.5h-2v7h7v-2M7 2.5h2.5V5M9.5 2.5 5.5 6.5" /></svg></a> : b.label}
                      {b.unverified && <span className="ml-2 pill pill-warn">starter idea, not checked</span>}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
