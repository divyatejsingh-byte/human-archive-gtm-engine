"use client";

import { useEffect, useState } from "react";
import { BRIEF_INDUSTRIES, DEFAULT_APP_SETTINGS } from "@/config/human-archive";
import type { AppSettingsRecord, IntegrationHealthItem } from "@/lib/ha-types";

function friendlyHealthLabel(item: IntegrationHealthItem) {
  if (item.status === "Connected (Verified)") return { cls: "pill-ok", text: "Connected" };
  if (item.status === "Configured (Untested)") return { cls: "pill-brand", text: "Ready — click to test" };
  if (item.status === "Degraded / Error") return { cls: "pill-bad", text: "Needs attention" };
  if (item.provider === "hunter") return { cls: "pill-neutral", text: "Optional fallback" };
  return { cls: "pill-warn", text: "Not set up yet" };
}

function friendlyProviderName(item: IntegrationHealthItem) {
  switch (item.provider) {
    case "database":
      return "Saved Workspace Data (Database)";
    case "native_email":
      return "Native Email Scraper + DNS MX (Active — Zero Credit)";
    case "serper":
      return "Google Search & Maps (Serper)";
    case "hunter":
      return "Hunter.io (Optional Secondary Source)";
    case "gemini":
      return "Summaries & Drafting Helper (Gemini)";
    case "resend":
      return "Email Sending (Resend)";
    case "linkedin":
      return "LinkedIn Helper";
  }
}

export default function SettingsStep({
  demo,
  settings,
  health,
  onTestIntegration,
  onSaveSettings,
}: {
  demo: boolean;
  settings: AppSettingsRecord;
  health: IntegrationHealthItem[];
  onTestIntegration: (provider: IntegrationHealthItem["provider"]) => Promise<void>;
  onSaveSettings: (next: Partial<AppSettingsRecord>) => Promise<void>;
}) {
  const [form, setForm] = useState<AppSettingsRecord>(settings);
  const [saving, setSaving] = useState(false);
  const [testingProvider, setTestingProvider] = useState<string | null>(null);
  const [confirmLiveToggle, setConfirmLiveToggle] = useState(false);
  const [liConnected, setLiConnected] = useState(false);
  const [liHasSessionFile, setLiHasSessionFile] = useState(false);
  const [liDemoUrl, setLiDemoUrl] = useState("https://www.linkedin.com/in/roshan-s-337760211");
  const [liAtCookie, setLiAtCookie] = useState("");
  const [liBusy, setLiBusy] = useState(false);
  const [liFeedback, setLiFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  useEffect(() => {
    fetch("/api/outreach/linkedin/auth", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!j) return;
        setLiConnected(!!j.connected);
        setLiHasSessionFile(!!j.hasSessionFile);
        if (j.demoLinkedinUrl) setLiDemoUrl(j.demoLinkedinUrl);
      })
      .catch(() => {});
  }, []);

  const handleVerifyLinkedin = async () => {
    setLiBusy(true);
    setLiFeedback(null);
    try {
      const r = await fetch("/api/outreach/linkedin/auth", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          liAt: liAtCookie.trim() || undefined,
          demoLinkedinUrl: liDemoUrl.trim() || undefined,
        }),
      });
      const j = (await r.json().catch(() => ({}))) as {
        ok?: boolean;
        connected?: boolean;
        messageButtonFound?: boolean | null;
        demoLinkedinUrl?: string;
        error?: string;
      };
      if (!r.ok || !j.ok) {
        setLiFeedback({ ok: false, text: j.error || "Could not verify LinkedIn session." });
        return;
      }
      setLiConnected(true);
      setLiHasSessionFile(true);
      setLiAtCookie("");
      if (j.demoLinkedinUrl) setLiDemoUrl(j.demoLinkedinUrl);
      const btnNote =
        j.messageButtonFound === true
          ? " Message button detected on target profile — ready to send Safe-Mode DMs!"
          : j.messageButtonFound === false
            ? " Logged in cleanly, though the Message button was not visible on that profile (make sure you are a 1st-degree connection)."
            : "";
      setLiFeedback({ ok: true, text: `LinkedIn session verified and saved locally (.linkedin-auth.json).${btnNote}` });
      await onTestIntegration("linkedin");
    } finally {
      setLiBusy(false);
    }
  };

  const handleDisconnectLinkedin = async () => {
    setLiBusy(true);
    setLiFeedback(null);
    try {
      await fetch("/api/outreach/linkedin/auth", { method: "DELETE" });
      setLiConnected(false);
      setLiHasSessionFile(false);
      setLiAtCookie("");
      setLiFeedback({ ok: true, text: "Disconnected and deleted local .linkedin-auth.json session file." });
    } finally {
      setLiBusy(false);
    }
  };

  const weightSum = form.weightTaskRichness + form.weightSiteScale + form.weightDecisionSpeed + form.weightContactVerif;
  const weightsValid = weightSum === 100;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!weightsValid) return;
    setSaving(true);
    try {
      await onSaveSettings(form);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page space-y-6">
      {/* Connection Status */}
      <section className="card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-ink">Connection Status</h2>
            <p className="mt-0.5 text-[13px] text-slate-600">
              Check whether your search, email, and database services are connected and working. Click <b>Test</b> to run a quick safe check.
            </p>
          </div>
          {demo && <span className="pill pill-warn">Sample Data is open (shows live server status)</span>}
        </div>

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
          {health.map((item) => {
            const pill = friendlyHealthLabel(item);
            return (
              <div key={item.provider} className="flex flex-col justify-between rounded-2xl border bg-slate-50/70 p-4 space-y-3">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-[13.5px] font-semibold text-ink">{friendlyProviderName(item)}</div>
                    <span className={`pill shrink-0 ${pill.cls}`}>{pill.text}</span>
                  </div>

                  <div className="mt-2.5 space-y-1 text-[12px] text-slate-600">
                    <div>
                      Last checked:{" "}
                      <span className="text-ink">
                        {item.lastSuccessAt ? new Date(item.lastSuccessAt).toLocaleString() : "Not tested yet"}
                      </span>
                    </div>
                    {item.lastFailureAt && (
                      <div>
                        Last problem:{" "}
                        <span className="text-rose-700">{new Date(item.lastFailureAt).toLocaleString()}</span>
                      </div>
                    )}
                    {item.errorDetail && (
                      <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11.5px] text-rose-800 break-words">
                        {item.errorDetail}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 border-t pt-2.5">
                  <span className="text-[11.5px] text-slate-500">
                    {item.provider === "native_email"
                      ? "Active — Zero credit"
                      : item.provider === "hunter" && !item.configured
                        ? "Optional secondary source"
                        : item.configured
                          ? "Key configured"
                          : "Not configured"}
                  </span>
                  <button
                    type="button"
                    disabled={testingProvider === item.provider || !item.testSupported}
                    onClick={async () => {
                      setTestingProvider(item.provider);
                      try {
                        await onTestIntegration(item.provider);
                      } finally {
                        setTestingProvider(null);
                      }
                    }}
                    className="btn-secondary shrink-0 px-3 py-1 text-[12px]"
                  >
                    {testingProvider === item.provider ? "Testing..." : "Test Connection"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* LinkedIn DM Integration (Safe Mode Playwright) */}
      <section className="card p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-ink">LinkedIn DM Integration (Safe Mode Playwright)</h2>
            <p className="mt-0.5 text-[13px] text-slate-600">
              Connect your own LinkedIn session locally so clicking <b>Send LinkedIn DM</b> sends via Chromium. When{" "}
              <code className="text-[12px]">SAFE_DEMO_MODE=true</code>, every DM goes strictly to your Safe Test Recipient URL (capped at 15/day).
            </p>
          </div>
          <span className={`pill shrink-0 ${liConnected ? "pill-ok" : "pill-neutral"}`}>
            {liConnected ? "Connected & Ready" : "Safe Log Mode"}
          </span>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 text-[12.5px] text-slate-700 space-y-1">
          <div className="font-semibold text-ink">Quick 30-second connect (stays local in gitignored .linkedin-auth.json):</div>
          <ol className="list-decimal pl-5 space-y-1">
            <li>Open <b>linkedin.com</b> (signed into your LinkedIn account) in Chrome or Edge.</li>
            <li>Press <b>F12</b> → open <b>Application</b> tab → <b>Cookies</b> → <code className="text-[11.5px]">https://www.linkedin.com</code> → copy the <b>li_at</b> value.</li>
            <li>Paste it below and click <b>Verify &amp; Connect LinkedIn</b> (checks login &amp; recipient profile safely — sends 0 DMs).</li>
          </ol>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block text-[12.5px] font-medium text-ink">
            Safe Test Recipient LinkedIn URL (DEMO_LINKEDIN_URL)
            <input
              type="url"
              value={liDemoUrl}
              onChange={(e) => setLiDemoUrl(e.target.value)}
              placeholder="https://www.linkedin.com/in/..."
              className="mt-1 w-full rounded-xl border px-3 py-2 text-[13px]"
            />
          </label>
          <label className="block text-[12.5px] font-medium text-ink">
            LinkedIn <code className="text-[11.5px]">li_at</code> Session Cookie {liHasSessionFile ? "(saved locally)" : "(paste to connect)"}
            <input
              type="password"
              value={liAtCookie}
              onChange={(e) => setLiAtCookie(e.target.value)}
              placeholder={liHasSessionFile ? "Session saved — paste new li_at only to replace" : "Paste li_at cookie value"}
              autoComplete="off"
              className="mt-1 w-full rounded-xl border px-3 py-2 text-[13px]"
            />
          </label>
        </div>

        {liFeedback && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-[12.5px] ${
              liFeedback.ok
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-rose-200 bg-rose-50 text-rose-800"
            }`}
          >
            {liFeedback.text}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-[12px] text-slate-500">
            Session file is gitignored and never uploaded to GitHub. Disconnect in 1 click after recording your demo video.
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {(liConnected || liHasSessionFile) && (
              <button
                type="button"
                disabled={liBusy}
                onClick={handleDisconnectLinkedin}
                className="btn-secondary px-3.5 py-2 text-[13px]"
              >
                Disconnect &amp; Delete Session
              </button>
            )}
            <button
              type="button"
              disabled={liBusy}
              onClick={handleVerifyLinkedin}
              className="btn-accent px-4 py-2 text-[13px]"
            >
              {liBusy ? "Verifying session..." : "Verify & Connect LinkedIn"}
            </button>
          </div>
        </div>
      </section>

      <form onSubmit={handleSave} className="space-y-6">
        {/* 1. Search Defaults */}
        <section className="card p-6 space-y-4">
          <h2 className="text-[15px] font-semibold text-ink">Default Search Preferences</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <label className="block text-[12.5px] font-medium text-ink">
              Default industry
              <select
                value={form.defaultIndustry}
                onChange={(e) => setForm({ ...form, defaultIndustry: e.target.value })}
                className="mt-1 w-full rounded-xl border px-3 py-2 text-[13px]"
              >
                {BRIEF_INDUSTRIES.map((ind) => (
                  <option key={ind} value={ind}>
                    {ind}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-[12.5px] font-medium text-ink sm:col-span-2">
              Default cities
              <input
                type="text"
                value={form.defaultCities}
                onChange={(e) => setForm({ ...form, defaultCities: e.target.value })}
                className="mt-1 w-full rounded-xl border px-3 py-2 text-[13px]"
              />
            </label>
            <label className="block text-[12.5px] font-medium text-ink">
              Default number of businesses
              <input
                type="number"
                min={1}
                max={50}
                value={form.defaultTargetCount}
                onChange={(e) => setForm({ ...form, defaultTargetCount: Number(e.target.value) || 50 })}
                className="mt-1 w-full rounded-xl border px-3 py-2 text-[13px]"
              />
            </label>
          </div>
          <label className="block max-w-xs text-[12.5px] font-medium text-ink">
            Minimum workers on site
            <input
              type="number"
              min={1}
              max={100}
              value={form.minWorkerThreshold}
              onChange={(e) => setForm({ ...form, minWorkerThreshold: Number(e.target.value) || 3 })}
              className="mt-1 w-full rounded-xl border px-3 py-2 text-[13px]"
            />
          </label>
        </section>

        {/* 2. How Businesses Are Ranked */}
        <section className="card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-semibold text-ink">How We Score &quot;How Good a Match?&quot;</h2>
            <span className={`pill tabular-nums ${weightsValid ? "pill-ok" : "pill-bad"}`}>Total: {weightSum}/100</span>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <label className="block text-[12.5px] font-medium text-ink">
              Type of work
              <input
                type="number"
                min={0}
                max={100}
                value={form.weightTaskRichness}
                onChange={(e) => setForm({ ...form, weightTaskRichness: Number(e.target.value) || 0 })}
                className="mt-1 w-full rounded-xl border px-3 py-2 text-[13px]"
              />
            </label>
            <label className="block text-[12.5px] font-medium text-ink">
              Number of workers
              <input
                type="number"
                min={0}
                max={100}
                value={form.weightSiteScale}
                onChange={(e) => setForm({ ...form, weightSiteScale: Number(e.target.value) || 0 })}
                className="mt-1 w-full rounded-xl border px-3 py-2 text-[13px]"
              />
            </label>
            <label className="block text-[12.5px] font-medium text-ink">
              How fast they can approve
              <input
                type="number"
                min={0}
                max={100}
                value={form.weightDecisionSpeed}
                onChange={(e) => setForm({ ...form, weightDecisionSpeed: Number(e.target.value) || 0 })}
                className="mt-1 w-full rounded-xl border px-3 py-2 text-[13px]"
              />
            </label>
            <label className="block text-[12.5px] font-medium text-ink">
              Contact details found
              <input
                type="number"
                min={0}
                max={100}
                value={form.weightContactVerif}
                onChange={(e) => setForm({ ...form, weightContactVerif: Number(e.target.value) || 0 })}
                className="mt-1 w-full rounded-xl border px-3 py-2 text-[13px]"
              />
            </label>
          </div>
        </section>

        {/* 3. Visit & Hour Estimates */}
        <section className="card p-6 space-y-4">
          <div>
            <h2 className="text-[15px] font-semibold text-ink">Visit Hours &amp; Payout Estimates</h2>
            <p className="mt-0.5 text-[12.5px] text-slate-600">
              Used only to give rough planning estimates in Business Details (not fixed offers).
            </p>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <label className="block text-[12.5px] font-medium text-ink">
              Recording hours per day
              <input
                type="number"
                step="0.5"
                min={1}
                max={12}
                value={form.assumedHoursPerDay}
                onChange={(e) => setForm({ ...form, assumedHoursPerDay: Number(e.target.value) || 5.5 })}
                className="mt-1 w-full rounded-xl border px-3 py-2 text-[13px]"
              />
            </label>
            <label className="block text-[12.5px] font-medium text-ink">
              Typical visit length (days)
              <input
                type="number"
                step="0.5"
                min={0.5}
                max={7}
                value={form.assumedDeploymentDays}
                onChange={(e) => setForm({ ...form, assumedDeploymentDays: Number(e.target.value) || 1.5 })}
                className="mt-1 w-full rounded-xl border px-3 py-2 text-[13px]"
              />
            </label>
            <label className="block text-[12.5px] font-medium text-ink">
              Share of workers on camera
              <input
                type="number"
                step="0.05"
                min={0.1}
                max={1}
                value={form.eligibleWorkerRatio}
                onChange={(e) => setForm({ ...form, eligibleWorkerRatio: Number(e.target.value) || 0.85 })}
                className="mt-1 w-full rounded-xl border px-3 py-2 text-[13px]"
              />
            </label>
            <label className="block text-[12.5px] font-medium text-ink">
              Example hourly rate (₹/hr)
              <input
                type="number"
                min={50}
                max={5000}
                value={form.illustrativePayoutPerHourINR}
                onChange={(e) => setForm({ ...form, illustrativePayoutPerHourINR: Number(e.target.value) || 350 })}
                className="mt-1 w-full rounded-xl border px-3 py-2 text-[13px]"
              />
            </label>
          </div>
        </section>

        {/* 4. Follow-ups & Safety */}
        <section className="card p-6 space-y-4">
          <h2 className="text-[15px] font-semibold text-ink">Follow-up Timing &amp; Safe Test Mode</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <label className="block text-[12.5px] font-medium text-ink">
              First follow-up (days after)
              <input
                type="number"
                min={1}
                max={14}
                value={form.followUpDay1}
                onChange={(e) => setForm({ ...form, followUpDay1: Number(e.target.value) || 3 })}
                className="mt-1 w-full rounded-xl border px-3 py-2 text-[13px]"
              />
            </label>
            <label className="block text-[12.5px] font-medium text-ink">
              Second follow-up (days after)
              <input
                type="number"
                min={2}
                max={30}
                value={form.followUpDay2}
                onChange={(e) => setForm({ ...form, followUpDay2: Number(e.target.value) || 6 })}
                className="mt-1 w-full rounded-xl border px-3 py-2 text-[13px]"
              />
            </label>
            <label className="block text-[12.5px] font-medium text-ink">
              Daily email limit
              <input
                type="number"
                min={1}
                max={500}
                value={form.dailyEmailCap}
                onChange={(e) => setForm({ ...form, dailyEmailCap: Number(e.target.value) || 25 })}
                className="mt-1 w-full rounded-xl border px-3 py-2 text-[13px]"
              />
            </label>
            <label className="block text-[12.5px] font-medium text-ink">
              Daily LinkedIn limit
              <input
                type="number"
                min={1}
                max={200}
                value={form.dailyDmCap}
                onChange={(e) => setForm({ ...form, dailyDmCap: Number(e.target.value) || 15 })}
                className="mt-1 w-full rounded-xl border px-3 py-2 text-[13px]"
              />
            </label>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-semibold text-ink text-[13.5px]">Safe Test Mode</div>
              <p className="text-[12.5px] text-slate-600">
                When enabled, any test emails go only to your team inbox instead of real businesses.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (form.safeDemoModeUi) setConfirmLiveToggle(true);
                else setForm({ ...form, safeDemoModeUi: true });
              }}
              className={`pill px-3.5 py-1.5 text-[12.5px] ${form.safeDemoModeUi ? "pill-ok" : "pill-bad"}`}
            >
              {form.safeDemoModeUi ? "Safe Test Mode On ✓" : "UI Safety Toggle Off"}
            </button>
          </div>
        </section>

        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setForm({ ...DEFAULT_APP_SETTINGS })}
            className="btn-secondary px-4 py-2 text-[13px]"
          >
            Reset to Defaults
          </button>
          <button type="submit" disabled={!weightsValid || saving} className="btn-accent px-6 py-2.5 text-[14px]">
            {saving ? "Saving..." : demo ? "Save Sample Settings" : "Save Settings"}
          </button>
        </div>
      </form>

      {confirmLiveToggle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
          <div className="card max-w-md p-6 space-y-4 shadow-xl">
            <h3 className="text-lg font-semibold text-ink">Keep Safe Test Mode On?</h3>
            <p className="text-[13px] text-slate-600">
              Safe Test Mode prevents accidentally emailing real businesses while testing. Server-side protection stays active as long as{" "}
              <code className="text-[12px]">SAFE_DEMO_MODE=true</code> is set in your environment.
            </p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setConfirmLiveToggle(false)} className="btn-secondary px-4 py-2 text-[13px]">
                Keep Safe Test Mode On
              </button>
              <button
                onClick={() => {
                  setForm({ ...form, safeDemoModeUi: false });
                  setConfirmLiveToggle(false);
                }}
                className="rounded-xl bg-rose-600 px-4 py-2 text-[13px] font-medium text-white"
              >
                Turn Off UI Toggle
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
