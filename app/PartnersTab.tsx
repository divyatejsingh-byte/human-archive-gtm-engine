"use client";
import { useCallback, useEffect, useRef, useState } from "react";

interface Crit { id: string; name: string; points: number; max: number; reason: string }
interface Partner {
  id: string; name: string; domain: string; city: string | null; state: string | null; country: string | null; partnerType: string;
  servedVerticals: string[]; techEcosystems: string[]; estimatedHeadcount: number | null; partnerFitScore: number | null; fitRationale: string | null;
  scoreBreakdown: Crit[]; evidenceUrls: string[]; pocName: string | null; pocTitle: string | null; pocEmail: string | null; emailStatus: string | null;
  pocFirstName: string | null; pocLastName: string | null; pocPhone: string | null; phoneSource: string | null; enrichmentSource: string; hunterLookupDone: boolean; apolloLookupDone: boolean; draftSubject: string | null; draftBody: string | null; status: string; scanState: string; lastError: string | null;
  foundBy: string | null; approvedAt: string | null; sentAt: string | null; sendMode: string | null;
}
interface Tool { tool: string; tried: number; found: number; queued: number; note?: string }
interface Data {
  partners: Partner[]; counts: Record<string, number>; waiting: number; scanning: boolean;
  industries: { key: string; label: string }[]; types: { key: string; label: string }[]; statuses: string[]; titles: string[]; qualifyScore: number;
  lastRun: { note: string | null; queued: number; skippedKnown: number; tools: Tool[] } | null;
  sending: { live: boolean; strict: boolean }; credits: { hunter: number; serper: number };
  providers: { hunter: { mode: string; exhausted: boolean; until: string | null; available: number | null }; apollo: { configured: boolean } };
}

const TOOL_NAME: Record<string, string> = { hunter_discover: "Hunter Discover", serper: "Google (Serper)", gemini_search: "Gemini + Google Search" };
const STATUS_LABEL: Record<string, string> = { discovered: "Discovered", qualified: "Qualified", approved_to_send: "Approved to send", contacted: "Contacted", partner_active: "Active partner", rejected: "Rejected" };
const STATUS_TINT: Record<string, string> = {
  discovered: "bg-slate-100 text-slate-600 border-slate-200", qualified: "bg-amber-50 text-amber-700 border-amber-200", approved_to_send: "bg-indigo-50 text-indigo-700 border-indigo-200",
  contacted: "bg-sky-50 text-sky-700 border-sky-200", partner_active: "bg-emerald-50 text-emerald-700 border-emerald-200", rejected: "bg-rose-50 text-rose-600 border-rose-200",
};
const EMAIL_LABEL: Record<string, string> = { valid: "Verified", accept_all: "Likely OK", invalid: "Bad address", unknown: "Unconfirmed" };
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const where = (p: Partner) => [p.city, p.state].filter(Boolean).join(", ") || (p.country === "US" ? "United States" : p.country === "other" ? "Outside the US" : "Location unknown");
const scoreTint = (s: number | null, q: number) => (s == null ? "bg-slate-100 text-slate-500" : s >= q ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-600");

export default function PartnersTab({ setToast }: { setToast: (t: { msg: string; err?: boolean }) => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [type, setType] = useState("all");
  const [vertical, setVertical] = useState("all");
  const [status, setStatus] = useState("all");
  const [selId, setSelId] = useState<string | null>(null);
  const [phase, setPhase] = useState<"idle" | "searching" | "scanning">("idle");
  const [busy, setBusy] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [newDomain, setNewDomain] = useState("");
  const stop = useRef(false);
  const checked = useRef(false);

  const load = useCallback(async (_force?: boolean) => {
    const qs = new URLSearchParams({ type, vertical, status });
    if (!checked.current) { qs.set("check", "1"); checked.current = true; }
    const r = await fetch(`/api/partners?${qs}`, { cache: "no-store" });
    if (r.ok) { const d = (await r.json()) as Data; setData(d); return d; }
    return null;
  }, [type, vertical, status]);
  useEffect(() => { load(); }, [load]);

  const sel = data?.partners.find((p) => p.id === selId) ?? null;
  useEffect(() => { setSubject(sel?.draftSubject ?? ""); setBody(sel?.draftBody ?? ""); }, [sel?.id, sel?.draftSubject, sel?.draftBody]);

  async function scanLoop() {
    setPhase("scanning");
    stop.current = false;
    try {
      for (let i = 0; i < 40 && !stop.current; i++) {
        const r = await fetch("/api/partners/step", { method: "POST" });
        const d = await r.json().catch(() => ({}));
        await load();
        if (!r.ok) { setToast({ msg: d.error || "Scan step failed", err: true }); break; }
        if (!d.remaining || !d.processed) break;
      }
    } finally {
      setPhase("idle");
      const fresh = await load();
      if (fresh) setToast({ msg: `Scan finished. ${fresh.counts.qualified ?? 0} qualified so far.` });
    }
  }

  async function find() {
    const ok = window.confirm(
      "Find up to 10 NEW agencies and partners?\n\n" +
      "It searches Hunter Discover (free), Google via Serper (up to 4 searches) and Gemini with Google Search for US vertical agencies, RevOps/MarTech consultancies, data warehouse partners and fractional CMO firms serving your ICP industries. Every brand already known (leads, scans, other partners) is skipped, and each search runs only once.\n\n" +
      "Each new agency's own website is scanned and scored from 0 to 100. Only agencies scoring 60 or more get a Hunter contact lookup and a co-sell draft, and nothing is sent without your approval.\n\nContinue?",
    );
    if (!ok) return;
    setPhase("searching");
    const r = await fetch("/api/partners/discover", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ count: 10 }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setPhase("idle"); setToast({ msg: d.error || "Search failed", err: true }); return; }
    setToast({ msg: d.note });
    await load();
    if (d.queued > 0) await scanLoop(); else setPhase("idle");
  }

  async function act(action: string, extra: Record<string, unknown> = {}, okMsg?: string) {
    if (!sel) return false;
    setBusy(action);
    const r = await fetch("/api/partners/action", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: sel.id, action, ...extra }) });
    const d = await r.json().catch(() => ({}));
    setBusy(null);
    if (!r.ok) { setToast({ msg: d.error || "That did not work", err: true }); return false; }
    if (d.note) setToast({ msg: d.note }); else if (okMsg) setToast({ msg: okMsg });
    await load();
    return true;
  }
  async function send() {
    if (!sel) return;
    setBusy("send");
    const r = await fetch("/api/partners/send", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: sel.id }) });
    const d = await r.json().catch(() => ({}));
    setBusy(null);
    if (!r.ok) { setToast({ msg: d.error || "Send failed", err: true }); return; }
    setToast({ msg: d.mode === "resend" ? `Sent to ${d.to}` : "Recorded as sent (practice mode: nothing was emailed)" });
    await load();
  }
  async function addDomain() {
    if (!newDomain.trim()) return;
    const r = await fetch("/api/partners/action", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "add", domain: newDomain }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.added) { setToast({ msg: d.reason || d.error || "Could not add it", err: true }); return; }
    setNewDomain("");
    setToast({ msg: "Added. Scanning it now." });
    await load();
    await scanLoop();
  }

  async function enrichOne() {
    if (!sel) return;
    setBusy("enrich");
    const r = await fetch(`/api/partners/${sel.id}/enrich`, { method: "POST" });
    const d = await r.json().catch(() => ({}));
    setBusy(null);
    if (!r.ok) { setToast({ msg: d.error || "Lookup failed", err: true }); return; }
    const calls = d.calls ? `${d.calls.hunter} Hunter and ${d.calls.apollo} Apollo call(s)` : "";
    setToast({ msg: d.cached ? "Already saved. No calls made." : `${d.email ? "Email found. " : "No email found. "}${d.phone ? "Phone found. " : "No phone found. "}(${calls}) ${(d.notes ?? []).join(". ")}` });
    await load(true);
  }
  async function enrichBulk() {
    const ok = window.confirm("Get email and phone for the qualified agencies that still need them?\n\nIt asks Hunter first (free credits) and switches to Apollo automatically when Hunter is out of credits or has no phone. Each provider is used at most once per agency. Up to 5 are done per round.\n\nContinue?");
    if (!ok) return;
    setBusy("bulk");
    stop.current = false;
    try {
      for (let i = 0; i < 20 && !stop.current; i++) {
        const r = await fetch("/api/partners/enrich", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
        const d = await r.json().catch(() => ({}));
        await load(true);
        if (!r.ok) { setToast({ msg: d.error || "Lookup failed", err: true }); break; }
        if (!d.processed || !d.remaining) break;
        // stop if a whole round produced nothing new (everything left is already tried)
        if (!(d.results ?? []).some((x: { calls?: { hunter: number; apollo: number } }) => x.calls && (x.calls.hunter || x.calls.apollo))) break;
      }
      setToast({ msg: "Email and phone lookup finished." });
    } finally { setBusy(null); }
  }

  const q = data?.qualifyScore ?? 60;
  const needEnrich = data ? data.partners.filter((p) => (p.partnerFitScore ?? 0) >= q && (p.status === "qualified" || p.status === "approved_to_send") && (!p.pocEmail || !p.pocPhone) && !(p.hunterLookupDone && p.apolloLookupDone)).length : 0;
  const hp = data?.providers;
  const pill = !hp ? null : hp.hunter.mode === "off" ? { text: hp.apollo.configured ? "Hunter not set · Apollo ready" : "Hunter and Apollo not set", cls: "border-slate-200 bg-slate-100 text-slate-600" }
    : hp.hunter.exhausted ? (hp.apollo.configured ? { text: "Hunter Exhausted → Apollo Fallback Active", cls: "border-amber-200 bg-amber-50 text-amber-700" } : { text: "Hunter Exhausted · add APOLLO_API_KEY", cls: "border-rose-200 bg-rose-50 text-rose-700" })
    : { text: hp.hunter.mode === "test" ? "Hunter test mode" : "Hunter Free Credits Active", cls: "border-emerald-200 bg-emerald-50 text-emerald-700" };
  const dirty = !!sel && (subject !== (sel.draftSubject ?? "") || body !== (sel.draftBody ?? ""));
  const sendable = !!sel && sel.status === "approved_to_send" && !!sel.pocEmail && (sel.emailStatus === "valid" || sel.emailStatus === "accept_all") && !dirty;
  const running = phase !== "idle";
  const sel2 = "rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500";

  return (
    <div className="min-h-0 flex-1 overflow-auto bg-slate-50 p-4">
      <div className="mx-auto max-w-[1500px] space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-3xl">
            <h2 className="text-3xl">Channel Partners &amp; Agencies</h2>
            <p className="mt-1 text-[15px] text-slate-600">US agencies and consultancies that already serve your ICP industries, and could co-sell Sortment to their clients. Found, scanned and scored for you; you approve every email.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {pill && <span className={`rounded-full border px-3 py-1.5 text-xs font-medium ${pill.cls}`} title={hp?.hunter.available != null ? `Hunter searches left: ${hp.hunter.available}` : "Emails and phones are only fetched when you press Get Email & Phone"}>{pill.text}</span>}
            {needEnrich > 0 && !running && <button onClick={enrichBulk} disabled={!!busy} className="btn-secondary px-4 py-2 text-sm">{busy === "bulk" ? "Getting contacts…" : `Get Email & Phone for qualified (${needEnrich})`}</button>}
            {data && data.waiting > 0 && !running && <button onClick={scanLoop} className="btn-secondary px-4 py-2 text-sm">Continue scanning ({data.waiting})</button>}
            {phase === "scanning" && <button onClick={() => { stop.current = true; }} className="btn-secondary px-4 py-2 text-sm">Stop after this step</button>}
            <button onClick={find} disabled={running} className="btn-primary px-5 py-2.5 text-sm">{phase === "searching" ? "Searching…" : phase === "scanning" ? "Scanning…" : "Find 10 New Agencies / Partners"}</button>
          </div>
        </div>

        {data?.lastRun && (
          <div className="rounded-2xl border bg-white p-3 text-xs text-slate-600">
            <div className="flex flex-wrap gap-x-5 gap-y-1">
              <span>Last search: <b>{data.lastRun.queued}</b> new</span>
              <span><b>{data.lastRun.skippedKnown}</b> already known, skipped (no credits)</span>
              <span>Today: <b>{data.credits.hunter}</b> Hunter credits, <b>{data.credits.serper}</b> web searches</span>
            </div>
            {data.lastRun.note && <p className="mt-1 text-slate-500">{data.lastRun.note}</p>}
            <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
              {data.lastRun.tools.map((t) => <span key={t.tool} className="rounded-full border bg-slate-50 px-2 py-0.5" title={t.note ?? ""}>{TOOL_NAME[t.tool] ?? t.tool}: {t.tried ? `${t.found} found, ${t.queued} new` : t.note ?? "not used"}</span>)}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-end gap-2">
          <div className="flex flex-wrap gap-1.5">
            {[{ key: "all", label: "All" }, ...(data?.types ?? [])].map((t) => (
              <button key={t.key} onClick={() => setType(t.key)} className={`rounded-full border px-3 py-1.5 text-sm transition ${type === t.key ? "border-indigo-300 bg-indigo-50 font-medium text-indigo-700" : "bg-white text-slate-600 hover:bg-slate-50"}`}>{t.label}</button>
            ))}
          </div>
          <label className="text-xs text-slate-500">Served vertical
            <select value={vertical} onChange={(e) => setVertical(e.target.value)} className={sel2 + " mt-1 block w-44"}><option value="all">All industries</option>{data?.industries.map((i) => <option key={i.key} value={i.key}>{i.label}</option>)}</select>
          </label>
          <label className="text-xs text-slate-500">Status
            <select value={status} onChange={(e) => setStatus(e.target.value)} className={sel2 + " mt-1 block w-48"}><option value="all">All (hides rejected)</option>{data?.statuses.map((s) => <option key={s} value={s}>{STATUS_LABEL[s] ?? s}</option>)}</select>
          </label>
          <div className="ml-auto flex items-center gap-2">
            <input value={newDomain} onChange={(e) => setNewDomain(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addDomain()} placeholder="Add an agency website…" className={sel2 + " w-56"} />
            <button onClick={addDomain} disabled={running || !newDomain.trim()} className="btn-secondary px-4 py-2 text-sm disabled:opacity-40">Add</button>
          </div>
        </div>

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          {/* LIST */}
          <div className="overflow-hidden rounded-2xl border bg-white">
            {data && data.partners.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-600">No agencies here yet. Press <b>Find 10 New Agencies / Partners</b> to search your ICP industries, or add one by website.</div>
            ) : (
              <table className="w-full text-left text-sm">
                <thead><tr className="border-b text-xs text-slate-500"><th className="px-3 py-2 font-medium">Agency</th><th className="font-medium">Type</th><th className="font-medium">Decision-maker</th><th className="font-medium">Staff</th><th className="font-medium">Fit</th><th className="pr-3 font-medium">Status</th></tr></thead>
                <tbody>
                  {data?.partners.map((p) => (
                    <tr key={p.id} onClick={() => setSelId(p.id)} className={`cursor-pointer border-b last:border-0 hover:bg-slate-50 ${selId === p.id ? "bg-indigo-50/60" : ""}`}>
                      <td className="min-w-0 px-3 py-2.5"><div className="break-words font-medium">{p.name}</div><div className="break-all text-xs text-slate-400">{p.domain} · {where(p)}</div></td>
                      <td className="pr-2 text-xs text-slate-600">{data.types.find((t) => t.key === p.partnerType)?.label ?? p.partnerType}</td>
                      <td className="max-w-[170px] pr-2 text-xs text-slate-600">{p.pocName ? <><div className="break-words font-medium text-slate-700">{p.pocName}</div><div className="break-words text-slate-400">{p.pocTitle}</div></> : "–"}</td>
                      <td className="pr-2 text-xs text-slate-600">{p.estimatedHeadcount ?? "–"}</td>
                      <td className="pr-2"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${scoreTint(p.partnerFitScore, q)}`}>{p.scanState === "queued" ? "waiting" : p.partnerFitScore ?? "–"}</span></td>
                      <td className="pr-3"><span className={`rounded-full border px-2 py-0.5 text-xs ${STATUS_TINT[p.status]}`}>{STATUS_LABEL[p.status] ?? p.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* DRAWER */}
          <div className="space-y-3 lg:sticky lg:top-2">
            {!sel ? (
              <div className="rounded-2xl border border-dashed bg-white p-8 text-center text-sm text-slate-600">Pick an agency to verify why it fits and to review the partnership email before anything is sent.</div>
            ) : (
              <>
                <div className="rounded-2xl border bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="break-words text-xl">{sel.name}</h3>
                      <a href={`https://${sel.domain}`} target="_blank" rel="noreferrer" className="break-all text-sm text-indigo-600 hover:underline">{sel.domain}</a>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className={`rounded-full px-2.5 py-1 text-sm font-semibold ${scoreTint(sel.partnerFitScore, q)}`}>Fit {sel.partnerFitScore ?? "–"}</span>
                      <span className={`rounded-full border px-2 py-0.5 text-xs ${STATUS_TINT[sel.status]}`}>{STATUS_LABEL[sel.status] ?? sel.status}</span>
                    </div>
                  </div>
                  <dl className="facts-grid mt-3 grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-xs">
                    <dt className="text-slate-500">Type</dt><dd>{data?.types.find((t) => t.key === sel.partnerType)?.label ?? sel.partnerType}</dd>
                    <dt className="text-slate-500">Location</dt><dd>{where(sel)}</dd>
                    <dt className="text-slate-500">Team size</dt><dd>{sel.estimatedHeadcount ?? <span className="text-slate-400">not stated</span>}</dd>
                    <dt className="text-slate-500">Serves</dt><dd>{sel.servedVerticals.length ? sel.servedVerticals.map((k) => data?.industries.find((i) => i.key === k)?.label ?? k).join(", ") : <span className="text-slate-400">no ICP industry shown</span>}</dd>
                    <dt className="text-slate-500">Ecosystems</dt><dd className="flex flex-wrap gap-1">{sel.techEcosystems.length ? sel.techEcosystems.map((t) => <span key={t} className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] text-indigo-700">{t}</span>) : <span className="text-slate-400">none named</span>}</dd>
                    <dt className="text-slate-500">Found by</dt><dd>{TOOL_NAME[sel.foundBy ?? ""] ?? sel.foundBy ?? "–"}</dd>
                  </dl>
                  {sel.lastError && <p className="mt-2 rounded-lg bg-rose-50 p-2 text-xs text-rose-700">{sel.lastError}</p>}
                  {sel.scanState === "queued" && <p className="mt-2 text-xs text-slate-500">Waiting to be scanned.</p>}
                </div>

                {sel.scoreBreakdown.length > 0 && (
                  <div className="rounded-2xl border bg-white p-4 text-sm">
                    <h4 className="mb-2 font-semibold">Why this score</h4>
                    <div className="space-y-2.5">
                      {sel.scoreBreakdown.map((c) => (
                        <div key={c.id}>
                          <div className="flex justify-between gap-3 text-xs"><span className="min-w-0 break-words font-medium">{c.name}</span><span className="shrink-0 font-medium">{c.points}/{c.max}</span></div>
                          <div className="mt-1 h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-emerald-500" style={{ width: `${(c.points / c.max) * 100}%` }} /></div>
                          <p className="mt-0.5 text-xs text-slate-500">{c.reason}</p>
                        </div>
                      ))}
                    </div>
                    {sel.evidenceUrls.length > 0 && <details className="mt-3 text-xs"><summary className="cursor-pointer text-indigo-600">Pages read ({sel.evidenceUrls.length})</summary><ul className="mt-1 space-y-0.5">{sel.evidenceUrls.map((u) => <li key={u}><a href={u} target="_blank" rel="noreferrer" className="break-all text-slate-500 hover:underline">{u}</a></li>)}</ul></details>}
                  </div>
                )}

                <div className="rounded-2xl border bg-white p-4 text-sm">
                  <div className="mb-2 flex items-center justify-between gap-2"><h4 className="font-semibold">Contact</h4><span className="text-[11px] text-slate-400">{sel.hunterLookupDone ? "Hunter done" : "Hunter not used"} · {sel.apolloLookupDone ? "Apollo done" : "Apollo not used"}</span></div>
                  <dl className="facts-grid grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-2 text-xs">
                    <dt className="text-slate-500">Decision-maker</dt>
                    <dd>{sel.pocName ? <><span className="font-medium">{sel.pocName}</span>{sel.pocTitle ? <span className="text-slate-500">, {sel.pocTitle}</span> : null}{" "}<span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600">{sel.enrichmentSource === "hunter" || sel.enrichmentSource === "apollo" ? "From " + sel.enrichmentSource : "Scraped from site"}</span></> : <span className="text-slate-400">No named decision-maker on the site</span>}</dd>
                    <dt className="text-slate-500">Email</dt>
                    <dd>{sel.pocEmail ? <span className="flex flex-wrap items-center gap-1.5"><span className="break-all">{sel.pocEmail}</span><span className={`rounded-full border px-2 py-0.5 text-[11px] ${sel.emailStatus === "valid" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : sel.emailStatus === "accept_all" ? "border-amber-200 bg-amber-50 text-amber-700" : "border-rose-200 bg-rose-50 text-rose-600"}`}>{EMAIL_LABEL[sel.emailStatus ?? "unknown"]}</span><span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] text-indigo-700">{sel.enrichmentSource === "apollo" ? "Apollo" : "Hunter"}</span></span> : <span className="text-slate-400">Not fetched yet</span>}</dd>
                    <dt className="text-slate-500">Phone</dt>
                    <dd>{sel.pocPhone ? <span className="flex flex-wrap items-center gap-1.5"><span>{sel.pocPhone}</span><span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] text-indigo-700">{sel.phoneSource === "apollo" ? "Apollo" : sel.phoneSource === "hunter" ? "Hunter" : "Website"}</span></span> : <span className="text-slate-400">Not fetched yet</span>}</dd>
                  </dl>
                  {(sel.partnerFitScore ?? 0) >= q && sel.status !== "rejected" ? (
                    <div className="mt-3">
                      <button onClick={enrichOne} disabled={!!busy || !!(sel.pocEmail && sel.pocPhone) || (sel.hunterLookupDone && sel.apolloLookupDone)} className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-50">{busy === "enrich" ? "Looking…" : sel.pocEmail && sel.pocPhone ? "Email & phone saved" : sel.hunterLookupDone && sel.apolloLookupDone ? "Already tried Hunter and Apollo" : "Get Email & Phone"}</button>
                      <p className="mt-1.5 text-[11px] text-slate-500">Uses Hunter first, then Apollo automatically if Hunter is out of credits or has no phone. Each is charged at most once per agency.{!hp?.apollo.configured ? " Apollo is not set up (APOLLO_API_KEY)." : ""}</p>
                    </div>
                  ) : <p className="mt-2 text-xs text-slate-500">Email and phone lookup is available for agencies scoring {q} or more.</p>}
                </div>

                {(sel.status !== "rejected" && sel.status !== "discovered") && (
                  <div className="rounded-2xl border bg-white p-4 text-sm">
                    <div className="mb-2 flex items-center justify-between"><h4 className="font-semibold">Partnership email <span className="font-normal text-slate-400">· written by AI</span></h4>
                      <button onClick={() => { const f = window.prompt("What should change? (optional)", ""); if (f !== null) act("redraft", { feedback: f }, "Draft rewritten. Review it again."); }} disabled={!!busy || sel.status === "contacted" || sel.status === "partner_active"} className="text-xs text-indigo-600 hover:underline disabled:opacity-40">{busy === "redraft" ? "Writing…" : "Re-draft"}</button></div>
                    {sel.draftBody ? (
                      <>
                        <input value={subject} onChange={(e) => setSubject(e.target.value)} className={sel2 + " w-full"} />
                        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={9} className={sel2 + " mt-2 w-full"} />
                        <div className="mt-1 flex items-center justify-between text-xs"><span className={words(body) >= 120 ? "text-rose-600" : "text-slate-500"}>{words(body)} words</span>{dirty && <button onClick={() => act("save_draft", { subject, body }, "Edits saved. Approval is needed again.")} disabled={!!busy} className="text-indigo-600 underline">Save edits</button>}</div>
                      </>
                    ) : <p className="text-xs text-slate-500">No draft yet. {sel.status === "qualified" ? "Press Re-draft to write one." : ""}</p>}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {sel.status === "qualified" && <button onClick={() => act("approve", {}, "Approved. It can now be sent.")} disabled={!!busy || !sel.draftBody || dirty} className="btn-primary px-4 py-2 text-xs disabled:opacity-40">Approve</button>}
                      {sel.status === "approved_to_send" && <button onClick={() => act("unapprove")} disabled={!!busy} className="btn-secondary px-3 py-2 text-xs">Withdraw approval</button>}
                      {sel.status === "approved_to_send" && <button onClick={send} disabled={!sendable || !!busy} title={sendable ? "" : "Needs an approved draft and a verified recipient"} className="btn-primary px-4 py-2 text-xs disabled:opacity-40">{busy === "send" ? "Sending…" : data?.sending.live ? "Send now" : "Send (practice, nothing is emailed)"}</button>}
                      {(sel.status === "approved_to_send" || sel.status === "qualified") && <button onClick={() => act("mark_contacted", {}, "Marked as contacted (nothing was sent).")} disabled={!!busy} className="btn-secondary px-3 py-2 text-xs" title="For outreach done outside the app">Mark contacted</button>}
                      {sel.status === "contacted" && <button onClick={() => act("mark_active", {}, "Marked as an active partner.")} disabled={!!busy} className="btn-primary px-4 py-2 text-xs">Mark active partner</button>}
                    </div>
                    {sel.status === "approved_to_send" && !sendable && <p className="mt-2 text-xs text-amber-700">{!sel.pocEmail ? "No recipient yet." : sel.emailStatus !== "valid" && sel.emailStatus !== "accept_all" ? "The recipient's address is not verified, so sending is blocked." : "Save your edits and approve again."}</p>}
                    {data && !data.sending.live && <p className="mt-2 text-xs text-slate-500">{data.sending.strict ? "Sending is off: add a Resend key. Real-data mode blocks practice sends." : "No Resend key: a send is only recorded."}</p>}
                  </div>
                )}

                <div className="flex gap-2">
                  {sel.status !== "rejected" ? <button onClick={() => act("reject", {}, "Rejected.")} disabled={!!busy} className="rounded-full border border-rose-300 px-3 py-1.5 text-xs text-rose-700 hover:bg-rose-50">Reject this agency</button>
                    : <button onClick={() => act("restore", {}, "Restored.")} disabled={!!busy} className="btn-secondary px-3 py-1.5 text-xs">Restore</button>}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
