"use client";
import { useState } from "react";
import { Wordmark } from "../Brand";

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
        window.location.href = next.startsWith("/") && !next.startsWith("//") ? next : "/";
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
    <main className="min-h-screen flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="flex justify-center mb-6">
          <Wordmark />
        </div>
        <form onSubmit={submit} className="card p-6 space-y-4">
          <div>
            <h1 className="text-lg font-semibold text-slate-900">{mode === "login" ? "Sign in" : "Forgot password"}</h1>
            <p className="text-sm text-slate-500 mt-1">
              {mode === "login" ? "Use your work email and the shared password." : "Enter your email and we'll send the password to it."}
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
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-500"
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
          <button disabled={busy} className="btn-primary w-full px-4 py-2 text-sm">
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
