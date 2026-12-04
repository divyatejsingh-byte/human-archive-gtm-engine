"use client";
import { LogoMark, Wordmark } from "./Brand";

export interface ApiStatus {
  serper: string;
  gemini: string;
  nativeEmail?: string;
  emailDiscoveryMode?: string;
  zerobounce: string;
  resend: string;
  linkedin: string;
  safeDemoMode: boolean;
  demoRecipientEmail: string;
  demoLinkedinUrl: string;
  demoWhatsappNumber?: string;
  authEnabled?: boolean;
  daily?: { emailsToday: number; emailCap: number; dmsToday: number; dmCap: number };
  usage?: { serperCreditsToday: number; zerobounceCreditsToday: number };
}

export type Mode = "live" | "demo";
export type DemoDatasetKey = "repair_50" | "healthcare_5";

const SAMPLE_CONNECTORS = [
  "Business search (Google Maps & web)",
  "Details & summary helper",
  "Native Email Scraper + DNS MX",
  "Test email sender",
  "LinkedIn message logger",
];

export default function TopBar({
  mode,
  onMode,
  demoDataset,
  onDemoDataset,
  status,
  me,
  onSignOut,
  onHome,
  onMenu,
}: {
  mode: Mode;
  onMode: (m: Mode) => void;
  demoDataset?: DemoDatasetKey;
  onDemoDataset?: (d: DemoDatasetKey) => void;
  status: ApiStatus | null;
  me: string | null;
  onSignOut: () => void;
  onHome: () => void;
  onMenu: () => void;
}) {
  const demo = mode === "demo";
  const rows: { name: string; on: boolean; note: string }[] = demo
    ? SAMPLE_CONNECTORS.map((name) => ({ name, on: true, note: "Using sample data" }))
    : status
      ? [
          {
            name: "Business search (Google)",
            on: status.serper === "live",
            note: status.serper === "live" ? "Ready" : "Not set up",
          },
          {
            name: "Writing & summary helper",
            on: status.gemini === "live",
            note: status.gemini === "live" ? "Ready" : "Built-in rules",
          },
          {
            name: "Native Email Scraper + DNS MX",
            on: true,
            note: "Active (Zero Credit)",
          },
          {
            name: "ZeroBounce Email Verifier",
            on: status.zerobounce === "live",
            note: status.zerobounce === "live" ? "Ready" : "Not set up",
          },
          {
            name: "Email sender",
            on: status.resend === "live",
            note: status.resend === "live" ? (status.safeDemoMode ? "Test inbox only" : "Ready") : "Preview log only",
          },
          {
            name: "LinkedIn sender",
            on: status.linkedin === "playwright",
            note: status.linkedin === "playwright" ? "Enabled" : "Preview log only",
          },
        ]
      : [];

  const liveCount = rows.filter((r) => r.on).length;
  const tone = demo ? "pill-warn" : !status ? "pill-neutral" : liveCount >= 2 ? "pill-ok" : "pill-neutral";

  const tab = (m: Mode, label: string, short: string) => {
    const on = mode === m;
    const cls =
      m === "demo"
        ? on
          ? "bg-surface font-semibold text-amber-800 shadow-[0_1px_2px_rgba(24,27,25,0.06)] ring-1 ring-amber-200"
          : "text-amber-700 hover:text-amber-900"
        : on
          ? "bg-surface font-semibold text-ink shadow-[0_1px_2px_rgba(24,27,25,0.06)] ring-1 ring-slate-200"
          : "text-slate-600 hover:text-ink";
    return (
      <button
        key={m}
        role="tab"
        aria-selected={on}
        onClick={() => onMode(m)}
        className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1 text-[13px] transition ${cls}`}
      >
        <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${m === "demo" ? "bg-amber-500" : on ? "bg-emerald-600" : "bg-slate-400"}`} />
        <span className="hidden sm:inline">{label}</span>
        <span className="sm:hidden">{short}</span>
      </button>
    );
  };

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b bg-surface/95 px-4 backdrop-blur sm:px-6">
      <button onClick={onMenu} className="-ml-1 rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden" aria-label="Open menu">
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <path d="M3 5.5h14M3 10h14M3 14.5h14" />
        </svg>
      </button>

      <button onClick={onHome} className="flex items-center gap-2.5" aria-label="Human Archive GTM Engine home">
        <LogoMark size={26} />
        <span aria-hidden className="hidden h-5 w-px bg-slate-200 sm:block" />
        <Wordmark showSubtitle className="hidden whitespace-nowrap sm:inline-flex" />
      </button>

      <div role="tablist" aria-label="Workspace mode" className="ml-2 flex items-center gap-0.5 rounded-xl bg-sidebar p-1">
        {tab("live", "Live", "Live")}
        {tab("demo", "Sample Data", "Sample")}
      </div>

      {demo && demoDataset && onDemoDataset && (
        <select
          aria-label="Sample dataset"
          value={demoDataset}
          onChange={(e) => onDemoDataset(e.target.value as DemoDatasetKey)}
          className="hidden rounded-xl border border-amber-200 bg-amber-50/80 px-2.5 py-1 text-[12px] font-medium text-amber-900 md:block"
        >
          <option value="repair_50">Repair Workshops · 50 Businesses</option>
          <option value="healthcare_5">Healthcare Labs · 5 Businesses</option>
        </select>
      )}

      <div className="ml-auto flex items-center gap-2">
        {!demo && status && (
          <span
            className={`pill hidden md:inline-flex ${status.safeDemoMode ? "pill-warn" : "pill-ok"}`}
            title={
              status.safeDemoMode
                ? `Safe Test Mode is on. Any test emails go only to ${status.demoRecipientEmail} — never to real businesses.`
                : "Live outreach mode enabled."
            }
          >
            {status.safeDemoMode ? "Safe Test Mode On" : "Direct Sending On"}
          </span>
        )}

        <details className="group relative hidden sm:block">
          <summary className={`pill ${tone} cursor-pointer list-none select-none py-1 text-[12px] [&::-webkit-details-marker]:hidden`}>
            {demo ? (demoDataset === "healthcare_5" ? "Sample: Healthcare (5)" : "Sample: Repair (50)") : status ? "Connections" : "Connections"}
          </summary>
          <div className="absolute right-0 z-40 mt-2 w-72 rounded-2xl border bg-surface p-4 text-[13px] shadow-md">
            <div className="eyebrow mb-2">{demo ? "Sample Workspace" : "Connection Status"}</div>
            {demo && (
              <p className="mb-3 text-[12.5px] text-slate-600">
                Explore pre-verified sample businesses safely. Changes stay in this browser session.
              </p>
            )}
            <ul className="space-y-2">
              {rows.map((r) => (
                <li key={r.name} className="flex items-center justify-between gap-3 text-[12.5px]">
                  <span className="text-slate-700">{r.name}</span>
                  <span className={`shrink-0 font-medium ${r.on ? "text-emerald-700" : "text-slate-500"}`}>{r.note}</span>
                </li>
              ))}
            </ul>
            {!demo && status?.safeDemoMode && (
              <p className="mt-3 border-t pt-2.5 text-[12px] text-amber-800">
                Safe Test Mode routes test emails to <span className="font-mono text-[11px]">{status.demoRecipientEmail}</span>.
              </p>
            )}
          </div>
        </details>

        {status?.authEnabled && (
          <button
            onClick={onSignOut}
            className="btn-secondary whitespace-nowrap px-3 py-1 text-[12.5px]"
            title={me ? `Signed in as ${me}` : "Sign out"}
          >
            Sign out
          </button>
        )}
      </div>
    </header>
  );
}
