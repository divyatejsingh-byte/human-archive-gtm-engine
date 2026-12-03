"use client";

import { useCallback, useEffect, useState } from "react";
import DemoWorkspace from "./DemoWorkspace";
import LandingPage from "./LandingPage";
import LiveWorkspace from "./LiveWorkspace";
import { isStepId, type StepId } from "./steps";
import type { Mode } from "./TopBar";

type AppView = "landing" | "live" | "demo";

/** "" or "#landing" is Landing Page; "#overview" is Live Agent; "#demo/overview" is Demo Mode. */
function parseHash(): { view: AppView; step: StepId } {
  const h = (typeof window === "undefined" ? "" : window.location.hash).replace("#", "");
  if (!h || h === "landing") {
    return { view: "landing", step: "overview" };
  }
  const demo = h === "demo" || h.startsWith("demo/");
  const s = demo ? h.slice(5) : h;
  return { view: demo ? "demo" : "live", step: isStepId(s) ? s : "overview" };
}

export default function Home() {
  const [view, setViewState] = useState<AppView | null>(null);
  const [step, setStepState] = useState<StepId>("overview");
  const [me, setMe] = useState<string | null>(null);

  useEffect(() => {
    const read = () => {
      const p = parseHash();
      setViewState(p.view);
      setStepState(p.step);
    };
    read();
    window.addEventListener("popstate", read);
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j && setMe(j.email))
      .catch(() => {});
    return () => window.removeEventListener("popstate", read);
  }, []);

  const go = useCallback((m: Mode, s: StepId) => {
    setViewState(m);
    setStepState(s);
    try {
      window.history.pushState(null, "", `#${m === "demo" ? "demo/" : ""}${s}`);
    } catch {
      // ignore
    }
  }, []);

  const goLanding = useCallback(() => {
    setViewState("landing");
    try {
      window.history.pushState(null, "", window.location.pathname || "/");
    } catch {
      // ignore
    }
  }, []);

  const setStep = useCallback((s: StepId) => go(view === "demo" ? "demo" : "live", s), [go, view]);
  const onMode = useCallback((m: Mode) => go(m, m === "demo" ? "leads" : "overview"), [go]);
  const signOut = useCallback(async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      window.location.href = "/login";
    }
  }, []);

  if (view === null) return <div className="min-h-screen bg-canvas" aria-busy="true" />;
  if (view === "landing") {
    return (
      <LandingPage
        onLaunchLive={(s = "overview") => go("live", s)}
        onLaunchDemo={(s = "leads") => go("demo", s)}
      />
    );
  }
  return view === "demo" ? (
    <DemoWorkspace step={step} setStep={setStep} onMode={onMode} onLanding={goLanding} me={me} onSignOut={signOut} />
  ) : (
    <LiveWorkspace step={step} setStep={setStep} onMode={onMode} onLanding={goLanding} me={me} onSignOut={signOut} />
  );
}
