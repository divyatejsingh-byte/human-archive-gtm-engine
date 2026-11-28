"use client";
import { LogoMark, Wordmark } from "./Brand";

export interface ApiStatus { gemini: string; hunter: string; resend: string; apollo?: string; serper?: string; strict?: boolean }
export type Mode = "live" | "demo";

const SANDBOX = "Connected (Static Demo Sandbox)";
const DEMO_APIS = ["Gemini AI", "Hunter.io", "Apollo.io", "Serper", "Resend"];

/** Minimal header: wordmark, the two workspace tabs (Live Workspace / Demo Mode), a connectors pill, sign out. */
export default function TopBar({ mode, onMode, status, me, onSignOut, onHome, onMenu }: {
  mode: Mode; onMode: (m: Mode) => void; status: ApiStatus | null; me: string | null; onSignOut: () => void; onHome: () => void; onMenu: () => void;
}) {
  const demo = mode === "demo";
  const rows: { name: string; on: boolean; note: string }[] = demo
    ? DEMO_APIS.map((name) => ({ name, on: true, note: SANDBOX }))
    : status ? [
      { name: "Gemini AI (writing and scoring)", on: status.gemini === "live", note: status.gemini === "live" ? "connected" : "not set, basic rules only" },
      { name: "Hunter.io (emails)", on: status.hunter === "live", note: status.hunter === "live" ? "connected" : status.hunter === "test" ? "test mode" : "not set" },
      { name: "Apollo.io (email and phone fallback)", on: status.apollo === "live", note: status.apollo === "live" ? "connected" : "not set" },
      { name: "Serper (Google search)", on: status.serper === "live", note: status.serper === "live" ? "connected" : "not set" },
      { name: "Resend (sending)", on: status.resend === "live", note: status.resend === "live" ? "connected" : "not set, nothing is really sent" },
    ] : [];
  const live = rows.filter((r) => r.on).length;
  const tone = demo ? "pill-warn" : !status ? "pill-neutral" : live === rows.length ? "pill-ok" : live >= 3 ? "pill-warn" : "pill-neutral";

  const tab = (m: Mode, label: string, short: string) => {
    const on = mode === m;
    const cls = m === "demo"
      ? on ? "bg-amber-100 font-semibold text-amber-700 shadow-card ring-1 ring-amber-200" : "text-amber-700 hover:bg-amber-50"
      : on ? "bg-surface font-semibold text-ink shadow-card ring-1 ring-black/5" : "text-slate-600 hover:bg-white/70";
    return (
      <button
        key={m} role="tab" aria-selected={on} onClick={() => onMode(m)}
        title={m === "demo" ? "A self-contained legal-sector walkthrough with verified sample data. It never touches your real data or sends an email." : "Your real workspace: your companies, events, competitors and drafts."}
        className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] transition-all sm:px-4 ${cls}`}
      >
        <span aria-hidden className={`h-2 w-2 rounded-full ${m === "demo" ? "bg-amber-600" : on ? "bg-emerald-500" : "bg-slate-400"}`} />
        <span className="hidden sm:inline">{label}</span><span className="sm:hidden">{short}</span>
      </button>
    );
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b bg-surface/90 px-4 backdrop-blur sm:px-5">
      <button onClick={onMenu} className="-ml-1 rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden" aria-label="Open steps menu">
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M3 5.5h14M3 10h14M3 14.5h14" /></svg>
      </button>
      <button onClick={onHome} className="flex items-center gap-2" aria-label="Sortment Pulse overview">
        <LogoMark size={22} />
        <Wordmark className="hidden !text-[17px] whitespace-nowrap sm:inline" />
      </button>

      <div role="tablist" aria-label="Workspace" className="ml-1 flex items-center gap-0.5 rounded-full bg-sidebar p-1 sm:ml-4 sm:gap-1">
        {tab("live", "Live Workspace", "Live")}
        {tab("demo", "Demo Mode", "Demo")}
      </div>

      <div className="ml-auto flex items-center gap-2">
        <details className="group relative hidden sm:block">
          <summary className={`pill ${tone} cursor-pointer list-none select-none whitespace-nowrap py-1.5 text-[12.5px] [&::-webkit-details-marker]:hidden`}>
            {demo ? "APIs: Static Demo Sandbox" : status ? `APIs ${live}/${rows.length}` : "APIs"}
          </summary>
          <div className="absolute right-0 z-40 mt-2 w-80 rounded-xl border bg-surface p-4 text-[13px] shadow-lg">
            <div className="eyebrow mb-2">{demo ? "Demo connectors" : "Connected services"}</div>
            {demo && <p className="mb-3 text-slate-600">These are simulated for the walkthrough. Nothing here uses real credentials, credits or your database.</p>}
            <ul className="space-y-2">
              {rows.map((r) => (
                <li key={r.name} className="flex items-start justify-between gap-3">
                  <span className="text-slate-700">{r.name}</span>
                  <span className={`shrink-0 text-right ${r.on ? "text-emerald-600" : "text-slate-500"}`}>{r.note}</span>
                </li>
              ))}
            </ul>
            {!demo && status?.strict && <p className="mt-3 border-t pt-3 text-slate-500">Real-data mode is on: nothing is invented or sent as a practice run.</p>}
          </div>
        </details>
        <button onClick={onSignOut} className="btn-secondary whitespace-nowrap px-3 py-1.5 text-[12.5px]" title={me ? `Signed in as ${me}` : "Sign out"}>Sign out</button>
      </div>
    </header>
  );
}
