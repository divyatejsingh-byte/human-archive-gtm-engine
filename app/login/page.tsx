"use client";
import { useState } from "react";
import { LogoMark, Wordmark } from "../Brand";

export default function LoginPage() {
  const [mode, setMode] = useState<"login" | "forgot">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setInfo("");
    try {
      const r = await fetch(mode === "login" ? "/api/auth/login" : "/api/auth/forgot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "login" ? { email, password } : { email }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(j.error || "Something went wrong.");
      } else if (mode === "login") {
        const next = new URLSearchParams(window.location.search).get("next") || "/";
        // Only a path on this same site is followed. "/\evil.com" and "/<tab>/evil.com" look like paths but browsers read them as another host.
        let dest = "/";
        try { const u = new URL(next, window.location.origin); if (u.origin === window.location.origin) dest = u.pathname + u.search + u.hash; } catch { /* keep "/" */ }
        window.location.href = dest;
      } else {
        setInfo(j.message || "Done.");
      }
    } catch {
      setError("Couldn't reach the server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main data-step="runner" className="flex min-h-screen items-center justify-center bg-tint/60 px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center justify-center gap-2.5 text-center">
          <LogoMark size={36} />
          <Wordmark showSubtitle className="items-center" />
        </div>
        <form onSubmit={submit} className="card space-y-4 p-7 shadow-lift">
          <div>
            <h1 className="text-[22px] font-semibold text-ink">{mode === "login" ? "Welcome back" : "Forgot your password?"}</h1>
            <p className="text-sm text-slate-500 mt-1">
              {mode === "login" ? "Sign in with your work email and the shared password." : "Enter your email and we'll send the password to it."}
            </p>
          </div>
          <label className="block text-sm text-slate-700">
            Email
            <input
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none"
            />
          </label>
          {mode === "login" && (
            <label className="block text-sm text-slate-700">
              Password
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </label>
          )}
          {error && <p className="text-sm text-rose-600">{error}</p>}
          {info && <p className="text-sm text-slate-700 rounded-xl bg-indigo-50 border border-indigo-200 p-3">{info}</p>}
          <button disabled={busy} className="btn-accent w-full px-4 py-2.5 text-[15px]">
            {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Email me the password"}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode(mode === "login" ? "forgot" : "login");
              setError("");
              setInfo("");
            }}
            className="w-full text-center text-sm text-indigo-600 hover:underline"
          >
            {mode === "login" ? "Forgot password?" : "Back to sign in"}
          </button>
        </form>
      </div>
    </main>
  );
}
