"use client";
import { STEPS, type StepId } from "./steps";

/** The left process sidebar: Overview, then the six steps in order. Each step has its own colour pill, so progress is something you can see. */
export default function Sidebar({ step, onStep, className = "" }: { step: StepId; onStep: (s: StepId) => void; className?: string }) {
  const activeIdx = STEPS.findIndex((s) => s.id === step);
  return (
    <nav aria-label="Steps" className={`flex w-64 shrink-0 flex-col gap-1 border-r bg-sidebar px-3 py-5 ${className}`}>
      {STEPS.map((s, i) => {
        const active = s.id === step;
        const done = s.n !== null && i < activeIdx;
        return (
          <div key={s.id} data-step={s.id}>
            {i === 0 && <div className="eyebrow mb-1.5 px-3">Workspace</div>}
            {i === 1 && <div className="eyebrow mb-1.5 mt-5 px-3">Your 6 steps</div>}
            <button
              onClick={() => onStep(s.id)}
              aria-current={active ? "page" : undefined}
              className={`group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-all ${active ? "bg-surface shadow-card ring-1 ring-black/5" : "hover:bg-white/70"}`}
            >
              {s.n ? (
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-mono text-[11.5px] font-semibold transition-colors ${active ? "bg-accent text-white" : done ? "bg-accent text-white opacity-60" : "bg-tint text-accent-text"}`}>
                  {done ? (
                    <svg width="13" height="13" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m2.5 6.4 2.3 2.3 4.7-5" /></svg>
                  ) : s.n}
                </span>
              ) : (
                <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-slate-600 shadow-card">
                  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 7.2 8 2.5l5.5 4.7V13a.5.5 0 0 1-.5.5H9.6V9.6H6.4v3.9H3a.5.5 0 0 1-.5-.5V7.2Z" /></svg>
                </span>
              )}
              <span className="min-w-0">
                <span className={`block text-[14px] leading-snug ${active ? "font-semibold text-ink" : "font-medium text-slate-700"}`}>{s.label}</span>
                <span className="block text-[12px] leading-snug text-slate-500">{s.hint}</span>
              </span>
            </button>
          </div>
        );
      })}
    </nav>
  );
}
