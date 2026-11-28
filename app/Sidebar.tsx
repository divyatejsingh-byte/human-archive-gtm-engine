"use client";
import { STEPS, type StepId } from "./steps";

/** The left process sidebar: Overview, then the six steps in order. A thin line links the steps so the sequence reads as one workflow. */
export default function Sidebar({ step, onStep, className = "" }: { step: StepId; onStep: (s: StepId) => void; className?: string }) {
  const activeIdx = STEPS.findIndex((s) => s.id === step);
  return (
    <nav aria-label="Process steps" className={`flex w-60 shrink-0 flex-col gap-0.5 border-r bg-surface px-3 py-5 ${className}`}>
      {STEPS.map((s, i) => {
        const active = s.id === step;
        const done = s.n !== null && i < activeIdx;
        return (
          <div key={s.id} className="relative">
            {/* connector between step badges */}
            {s.n !== null && i > 1 && <span aria-hidden className="absolute left-[21px] -top-1.5 h-2.5 w-px bg-slate-200" />}
            {i === 0 && <div className="eyebrow mb-1.5 px-3">Workspace</div>}
            {i === 1 && <div className="eyebrow mb-1.5 mt-5 px-3">GTM process</div>}
            <button
              onClick={() => onStep(s.id)}
              aria-current={active ? "page" : undefined}
              className={`group flex w-full items-start gap-3 rounded-lg px-3 py-2 text-left transition-colors ${active ? "bg-slate-100" : "hover:bg-slate-50"}`}
            >
              {s.n ? (
                <span className={`mt-px flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border font-mono text-[10.5px] ${active ? "border-ink bg-ink text-canvas" : done ? "border-slate-300 bg-slate-100 text-slate-600" : "border-slate-300 text-slate-500"}`}>{s.n}</span>
              ) : (
                <span aria-hidden className={`mt-px flex h-[22px] w-[22px] shrink-0 items-center justify-center text-slate-500`}>
                  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 7.2 8 2.5l5.5 4.7V13a.5.5 0 0 1-.5.5H9.6V9.6H6.4v3.9H3a.5.5 0 0 1-.5-.5V7.2Z" /></svg>
                </span>
              )}
              <span className="min-w-0">
                <span className={`block text-[13.5px] leading-snug ${active ? "font-semibold text-ink" : "font-medium text-slate-700"}`}>{s.label}</span>
                <span className="block text-[11.5px] leading-snug text-slate-500">{s.hint}</span>
              </span>
            </button>
          </div>
        );
      })}
    </nav>
  );
}
