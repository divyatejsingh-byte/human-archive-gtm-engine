"use client";
import { useState, type ReactNode } from "react";
import Sidebar from "./Sidebar";
import TopBar, { type ApiStatus, type DemoDatasetKey, type Mode } from "./TopBar";
import { stepOf, type StepId } from "./steps";

export default function Frame({
  mode,
  onMode,
  onLanding,
  demoDataset,
  onDemoDataset,
  status,
  me,
  onSignOut,
  step,
  onStep,
  leadCount,
  verificationAlertCount,
  followUpCount,
  checkedCount,
  sentCount,
  toast,
  onDismissToast,
  children,
}: {
  mode: Mode;
  onMode: (m: Mode) => void;
  onLanding?: () => void;
  demoDataset?: DemoDatasetKey;
  onDemoDataset?: (d: DemoDatasetKey) => void;
  status: ApiStatus | null;
  me: string | null;
  onSignOut: () => void;
  step: StepId;
  onStep: (s: StepId) => void;
  leadCount: number;
  verificationAlertCount: number;
  followUpCount: number;
  checkedCount: number;
  sentCount: number;
  toast: { msg: string; err?: boolean } | null;
  onDismissToast: () => void;
  children: ReactNode;
}) {
  const [menu, setMenu] = useState(false);
  const go = (s: StepId) => {
    setMenu(false);
    onStep(s);
  };
  const meta = stepOf(step);

  return (
    <div className="flex h-screen flex-col" data-workspace={mode} data-step={step}>
      <TopBar
        mode={mode}
        onMode={onMode}
        demoDataset={demoDataset}
        onDemoDataset={onDemoDataset}
        status={status}
        me={me}
        onSignOut={onSignOut}
        onHome={onLanding ?? (() => go("overview"))}
        onMenu={() => setMenu(true)}
      />

      {mode === "demo" && (
        <div className="flex flex-wrap items-center justify-center gap-2 border-b border-amber-200/80 bg-amber-50 px-4 py-1.5 text-[12.5px] text-amber-900">
          <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-amber-500" />
          <span>
            <b>Sample Data:</b>{" "}
            {demoDataset === "healthcare_5"
              ? "Viewing 5 healthcare labs in Delhi NCR (non-patient back-office workshops)."
              : "Viewing 50 pre-checked repair workshops in Delhi NCR & Hyderabad."}{" "}
            <button onClick={() => onMode("live")} className="font-semibold text-cobalt underline ml-1">
              Switch to Live Search
            </button>
          </span>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <Sidebar
          step={step}
          onStep={go}
          leadCount={leadCount}
          verificationAlertCount={verificationAlertCount}
          followUpCount={followUpCount}
          checkedCount={checkedCount}
          sentCount={sentCount}
          className="hidden lg:flex"
        />

        {menu && (
          <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-label="Menu">
            <div className="absolute inset-0 bg-ink/35" onClick={() => setMenu(false)} />
            <Sidebar
              step={step}
              onStep={go}
              leadCount={leadCount}
              verificationAlertCount={verificationAlertCount}
              followUpCount={followUpCount}
              checkedCount={checkedCount}
              sentCount={sentCount}
              className="relative h-full overflow-y-auto"
            />
          </div>
        )}

        <main className="min-h-0 min-w-0 flex-1 overflow-auto" aria-label={meta.title}>
          <div className="border-b bg-surface/75">
            <div className="mx-auto max-w-6xl px-5 py-5 sm:px-8">
              <h1 className="text-[22px] font-semibold tracking-tight text-ink sm:text-[24px]">{meta.title}</h1>
              <p className="mt-1 max-w-2xl text-[13.5px] text-slate-600">{meta.lead}</p>
            </div>
          </div>
          {children}
        </main>
      </div>

      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 flex max-w-md items-center gap-3 rounded-xl border bg-surface px-4 py-3 text-[13px] shadow-md ${
            toast.err ? "border-rose-200 text-rose-800" : "border-slate-200 text-ink"
          }`}
        >
          <span className="flex-1">{toast.msg}</span>
          <button onClick={onDismissToast} className="text-[12px] font-medium text-slate-500 hover:text-ink">
            Close
          </button>
        </div>
      )}
    </div>
  );
}
