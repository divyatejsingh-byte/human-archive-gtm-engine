"use client";
import { useState, type ReactNode } from "react";
import Sidebar from "./Sidebar";
import TopBar, { type ApiStatus, type Mode } from "./TopBar";
import { stepOf, type StepId } from "./steps";

/**
 * The page frame shared by both workspaces: header with the mode switcher, the colour-coded left sidebar (a drawer on mobile),
 * a tinted banner in the current step's colour, and the scrolling content area. Demo Mode adds a clear amber notice.
 */
export default function Frame({ mode, onMode, status, me, onSignOut, step, onStep, toast, onDismissToast, children }: {
  mode: Mode; onMode: (m: Mode) => void; status: ApiStatus | null; me: string | null; onSignOut: () => void;
  step: StepId; onStep: (s: StepId) => void; toast: { msg: string; err?: boolean } | null; onDismissToast: () => void; children: ReactNode;
}) {
  const [menu, setMenu] = useState(false);
  const go = (s: StepId) => { setMenu(false); onStep(s); };
  const meta = stepOf(step);
  return (
    <div className="flex h-screen flex-col" data-workspace={mode} data-step={step}>
      <TopBar mode={mode} onMode={onMode} status={status} me={me} onSignOut={onSignOut} onHome={() => go("overview")} onMenu={() => setMenu(true)} />
      {mode === "demo" && (
        <div className="flex items-center justify-center gap-2 border-b border-amber-200 bg-amber-100 px-4 py-1.5 text-[12.5px] text-amber-700">
          <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-amber-600" />
          <span><b className="font-semibold">Demo sandbox.</b> A legal-sector walkthrough with verified sample data. Nothing here touches your real data or sends an email.</span>
        </div>
      )}
      <div className="flex min-h-0 flex-1">
        <Sidebar step={step} onStep={go} className="hidden lg:flex" />
        {menu && (
          <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-label="Steps">
            <div className="absolute inset-0 bg-ink/40" onClick={() => setMenu(false)} />
            <Sidebar step={step} onStep={go} className="relative h-full overflow-y-auto" />
          </div>
        )}
        <main className="min-h-0 min-w-0 flex-1 overflow-auto" aria-label={meta.title}>
          {/* Step banner: a soft tint of the step's colour, so you can feel where you are. */}
          <div className="border-b bg-tint/70">
            <div className="mx-auto flex max-w-6xl items-center gap-4 px-6 py-5 sm:px-8">
              {meta.n ? (
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent font-mono text-[15px] font-semibold text-white shadow-card">{meta.n}</span>
              ) : (
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-ink text-white shadow-card"><svg width="19" height="19" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 7.2 8 2.5l5.5 4.7V13a.5.5 0 0 1-.5.5H9.6V9.6H6.4v3.9H3a.5.5 0 0 1-.5-.5V7.2Z" /></svg></span>
              )}
              <div className="min-w-0">
                <div className="text-[11.5px] font-semibold uppercase tracking-wider text-accent-text">{meta.n ? `Step ${meta.n} · ${meta.label}` : "Overview"}</div>
                <h1 className="text-[22px] leading-tight sm:text-[24px]">{meta.title}</h1>
                <p className="mt-0.5 max-w-2xl text-[14px] text-slate-600">{meta.lead}</p>
              </div>
            </div>
          </div>
          {children}
        </main>
      </div>
      {toast && (
        <div role="status" className={`fixed bottom-5 left-1/2 z-50 flex max-w-[92vw] -translate-x-1/2 items-center gap-4 rounded-2xl border bg-surface px-4 py-3 text-[13.5px] shadow-lift ${toast.err ? "border-rose-200 text-rose-700" : "text-ink"}`}>
          <span>{toast.msg}</span>
          <button onClick={onDismissToast} className="text-slate-500 underline">Dismiss</button>
        </div>
      )}
    </div>
  );
}
