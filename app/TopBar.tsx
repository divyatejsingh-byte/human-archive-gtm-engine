"use client";
import { LogoMark, Wordmark } from "./Brand";

export interface ApiStatus { gemini: string; hunter: string; resend: string; apollo?: string; serper?: string; strict?: boolean }

/** Ultra-minimal header: wordmark, mode pill, API status pill, sign out. */
export default function TopBar({ demo, onToggleDemo, status, me, onSignOut, onHome, onMenu }: {
  demo: boolean; onToggleDemo: () => void; status: ApiStatus | null; me: string | null; onSignOut: () => void; onHome: () => void; onMenu: () => void;
}) {
  const rows: { name: string; on: boolean; note: string }[] = status ? [
    { name: "Gemini (AI writing and scoring)", on: status.gemini === "live", note: status.gemini === "live" ? "connected" : "not set, basic rules only" },
    { name: "Hunter (emails)", on: status.hunter === "live", note: status.hunter === "live" ? "connected" : status.hunter === "test" ? "test mode" : "not set" },
    { name: "Apollo (email and phone fallback)", on: status.apollo === "live", note: status.apollo === "live" ? "connected" : "not set" },
    { name: "Serper (Google search)", on: status.serper === "live", note: status.serper === "live" ? "connected" : "not set" },
    { name: "Resend (sending)", on: status.resend === "live", note: status.resend === "live" ? "connected" : "not set, nothing is really sent" },
  ] : [];
  const live = rows.filter((r) => r.on).length;
  const tone = !status ? "pill-neutral" : live === rows.length ? "pill-ok" : live >= 3 ? "pill-warn" : "pill-neutral";

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b bg-canvas/90 px-4 backdrop-blur sm:px-5">
      <button onClick={onMenu} className="-ml-1 rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden" aria-label="Open steps menu">
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M3 5.5h14M3 10h14M3 14.5h14" /></svg>
      </button>
      <button onClick={onHome} className="flex items-center gap-2" aria-label="Sortment Pulse overview">
        <LogoMark size={22} />
        <Wordmark className="!text-[17px] whitespace-nowrap" />
      </button>

      <div className="ml-auto flex items-center gap-2">
        <button
          onClick={onToggleDemo}
          role="switch" aria-checked={demo}
          title={demo ? "Demo Mode shows a fixed set of real US law firms with every fact sourced. It never calls a paid service or sends email. Click to switch to Live Mode." : "Live Mode uses your real data and connected services. Click to switch back to the verified legal demo."}
          className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-[12.5px] font-medium transition-colors ${demo ? "border-indigo-200 bg-indigo-50 text-indigo-700" : "border-slate-300 text-slate-700 hover:bg-slate-100"}`}
        >
          <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${demo ? "bg-indigo-500" : "bg-emerald-500"}`} />
          <span className="hidden sm:inline">{demo ? "Demo Mode: Legal (Verified Data)" : "Live Mode"}</span>
          <span className="sm:hidden">{demo ? "Demo" : "Live"}</span>
        </button>

        <details className="group relative">
          <summary className={`pill ${tone} cursor-pointer list-none select-none whitespace-nowrap py-1.5 text-[12.5px] [&::-webkit-details-marker]:hidden`}>
            {status ? `APIs ${live}/${rows.length}` : "APIs"}
          </summary>
          <div className="absolute right-0 z-40 mt-2 w-80 rounded-xl border bg-surface p-4 text-[13px] shadow-lg">
            <div className="eyebrow mb-2">Connected services</div>
            {demo && <p className="mb-3 text-slate-600">Demo Mode never calls these. Switch to Live Mode to use them.</p>}
            <ul className="space-y-2">
              {rows.map((r) => (
                <li key={r.name} className="flex items-start justify-between gap-3">
                  <span className="text-slate-700">{r.name}</span>
                  <span className={`shrink-0 ${r.on ? "text-emerald-600" : "text-slate-500"}`}>{r.note}</span>
                </li>
              ))}
            </ul>
            {status?.strict && <p className="mt-3 border-t pt-3 text-slate-500">Real-data mode is on: nothing is invented or sent as a practice run.</p>}
          </div>
        </details>

        <button onClick={onSignOut} className="btn-secondary whitespace-nowrap px-3 py-1.5 text-[12.5px]" title={me ? `Signed in as ${me}` : "Sign out"}>Sign out</button>
      </div>
    </header>
  );
}
