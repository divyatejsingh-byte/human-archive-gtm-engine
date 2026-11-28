"use client";

import { useCallback, useEffect, useState } from "react";
import type { Company, Funnel } from "@/lib/ui-types";
import DemoWorkspace from "./DemoWorkspace";
import LiveWorkspace from "./LiveWorkspace";
import { isStepId, type StepId } from "./steps";
import type { Mode } from "./TopBar";

export type { Company, Funnel };

/** "#pipeline" is the Live Workspace; "#demo/pipeline" is Demo Mode. Live is the default. */
function parseHash(): { mode: Mode; step: StepId } {
  const h = (typeof window === "undefined" ? "" : window.location.hash).replace("#", "");
  const demo = h === "demo" || h.startsWith("demo/");
  const s = demo ? h.slice(5) : h;
  return { mode: demo ? "demo" : "live", step: isStepId(s) ? s : "overview" };
}

export default function Home() {
  // null until the URL hash has been read, so neither workspace mounts (and neither starts fetching) with the wrong mode.
  const [mode, setModeState] = useState<Mode | null>(null);
  const [step, setStepState] = useState<StepId>("overview");
  const [me, setMe] = useState<string | null>(null);

  useEffect(() => {
    const read = () => { const p = parseHash(); setModeState(p.mode); setStepState(p.step); };
    read();
    window.addEventListener("popstate", read);
    fetch("/api/auth/me").then((r) => (r.ok ? r.json() : null)).then((j) => j && setMe(j.email)).catch(() => {});
    return () => window.removeEventListener("popstate", read);
  }, []);

  const go = useCallback((m: Mode, s: StepId) => {
    setModeState(m); setStepState(s);
    try { window.history.pushState(null, "", `#${m === "demo" ? "demo/" : ""}${s}`); } catch { /* ignore */ }
  }, []);
  const setStep = useCallback((s: StepId) => go(mode ?? "live", s), [go, mode]);
  const onMode = useCallback((m: Mode) => go(m, "overview"), [go]);
  const signOut = useCallback(async () => { try { await fetch("/api/auth/logout", { method: "POST" }); } finally { window.location.href = "/login"; } }, []);

  if (mode === null) return <div className="min-h-screen bg-canvas" aria-busy="true" />;
  return mode === "demo"
    ? <DemoWorkspace step={step} setStep={setStep} onMode={onMode} me={me} onSignOut={signOut} />
    : <LiveWorkspace step={step} setStep={setStep} onMode={onMode} me={me} onSignOut={signOut} />;
}
