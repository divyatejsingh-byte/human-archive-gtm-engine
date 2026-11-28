"use client";
import { useState, type ReactNode } from "react";
import Sidebar from "./Sidebar";
import TopBar, { type ApiStatus, type Mode } from "./TopBar";
import type { StepId } from "./steps";

/** The page frame shared by both workspaces: header with the mode tabs, the left process sidebar (drawer on mobile), and the scrolling content area. */
export default function Frame({ mode, onMode, status, me, onSignOut, step, onStep, toast, onDismissToast, children }: {
  mode: Mode; onMode: (m: Mode) => void; status: ApiStatus | null; me: string | null; onSignOut: () => void;
  step: StepId; onStep: (s: StepId) => void; toast: { msg: string; err?: boolean } | null; onDismissToast: () => void; children: ReactNode;
}) {
  const [menu, setMenu] = useState(false);
  const go = (s: StepId) => { setMenu(false); onStep(s); };
  return (
    <div className="flex h-screen flex-col" data-workspace={mode}>
      <TopBar mode={mode} onMode={onMode} status={status} me={me} onSignOut={onSignOut} onHome={() => go("overview")} onMenu={() => setMenu(true)} />
      <div className="flex min-h-0 flex-1">
        <Sidebar step={step} onStep={go} className="hidden lg:flex" />
        {menu && (
          <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-label="Steps">
            <div className="absolute inset-0 bg-ink/40" onClick={() => setMenu(false)} />
            <Sidebar step={step} onStep={go} className="relative h-full overflow-y-auto" />
          </div>
        )}
        <main className="min-h-0 min-w-0 flex-1 overflow-auto" aria-label="Workspace content">{children}</main>
      </div>
      {toast && (
        <div role="status" className={`fixed bottom-5 left-1/2 z-50 flex max-w-[92vw] -translate-x-1/2 items-center gap-4 rounded-xl border bg-surface px-4 py-2.5 text-[13px] shadow-lg ${toast.err ? "border-rose-200 text-rose-700" : "text-ink"}`}>
          <span>{toast.msg}</span>
          <button onClick={onDismissToast} className="text-slate-500 underline">Dismiss</button>
        </div>
      )}
    </div>
  );
}
