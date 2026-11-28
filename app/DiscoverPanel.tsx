"use client";
import { useCallback, useEffect, useRef, useState } from "react";

interface Row {
  domain: string; status: string; attempts: number; error: string | null; retryAt: string | null;
  company: { id: string; name: string; icpScore: number | null; fit: string | null; employees: number | null; revenueUsdM: number | null; hq: string | null; contacts: number; drafted: boolean } | null;
}
interface Tool { tool: string; tried: number; found: number; queued: number; note?: string }
interface Status {
  run: { id: string; status: string; wanted: number; queued: number; skippedKnown: number; note: string | null; tools: Tool[] } | null;
  rows: Row[];
  counts: { total: number; scanned: number; fit: number; notFit: number; failed: number; waiting: number } | null;
  active: boolean;
  credits?: { hunter: { credits: number; limit: number }; serper: { credits: number } };
}

const TOOL_NAME: Record<string, string> = { gemini_search: "1. Gemini proposes", hunter_discover: "Hunter Discover (free top-up)", serper: "2. Google (Serper) shortlists" };
const toolText = (t: Tool) => {
  if (!t.tried) return t.note ?? "not used";
  if (t.tool === "gemini_search") return `${t.found} proposed, ${t.queued} new`;
  if (t.tool === "serper") return `${t.tried} checked, ${t.found} matched your ICP`;
  return `${t.found} found, ${t.queued} new`;
};

function chip(r: Row) {
  const c = r.company;
  if (r.status === "failed") return { text: "Could not read the site", cls: "bg-rose-50 text-rose-600 border-rose-200" };
  if (c && c.icpScore != null) return c.fit === "shortlisted" ? { text: `Good fit · ${c.icpScore}`, cls: "bg-emerald-50 text-emerald-600 border-emerald-200" } : { text: `Not a fit · ${c.icpScore}`, cls: "bg-slate-100 text-slate-600 border-slate-200" };
  if (r.status === "scraping") return { text: "Scanning…", cls: "bg-indigo-50 text-indigo-600 border-indigo-200" };
  if (r.status === "queued" && r.attempts > 0) return { text: "Will retry later", cls: "bg-amber-50 text-amber-700 border-amber-200" };
  return { text: "Waiting", cls: "bg-slate-100 text-slate-500 border-slate-200" };
}

export default function DiscoverPanel({ onChanged, onOpen, setToast }: { onChanged: () => Promise<void> | void; onOpen: (id: string) => void; setToast: (t: { msg: string; err?: boolean }) => void }) {
  const [st, setSt] = useState<Status | null>(null);
  const [phase, setPhase] = useState<"idle" | "searching" | "scanning">("idle");
  const stop = useRef(false);

  const refresh = useCallback(async () => {
    const r = await fetch("/api/discover", { cache: "no-store" });
    if (r.ok) { const s = (await r.json()) as Status; setSt(s); return s; }
    return null;
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  // Scan the found websites a couple at a time, so every call finishes quickly (the same step the "Step batch" button takes).
  async function scanLoop(quiet = false) {
    setPhase("scanning");
    stop.current = false;
    try {
      for (let guard = 0; guard < 40 && !stop.current; guard++) {
        const r = await fetch("/api/cron/daily-batch?chunk=1&wait=1", { method: "POST" });
        const d = await r.json().catch(() => ({}));
        const s = await refresh();
        await onChanged();
        if (!r.ok) { setToast({ msg: d.error || "Scan step failed", err: true }); break; }
        if (!s?.active || !d.hasMore) break;
      }
    } finally {
      setPhase("idle");
      const s = await refresh();
      if (!quiet && s?.counts) setToast({ msg: `Scanned ${s.counts.scanned} of ${s.counts.total}. ${s.counts.fit} fit your ICP.` });
    }
  }

  /** Scan what is queued, then keep topping up (Gemini proposes again, Serper shortlists) until 10 fit the ICP or the run's cap is reached. */
  async function scanAndTopUp(runId: string) {
    await scanLoop(true);
    for (let round = 0; round < 4 && !stop.current; round++) {
      setPhase("searching");
      const r = await fetch("/api/discover", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ topUp: runId }) });
      const d = await r.json().catch(() => ({}));
      await refresh();
      if (!r.ok) { setToast({ msg: d.error || "Top-up failed", err: true }); break; }
      if (d.done || !d.queued) break;
      await scanLoop(true);
    }
    setPhase("idle");
    const s = await refresh();
    if (s?.counts) setToast({ msg: `${s.counts.fit} of ${s.run?.wanted ?? 10} fit your ICP (scanned ${s.counts.scanned}).` });
  }

  async function find() {
    const ok = window.confirm(
      "Find 10 NEW companies that meet your ICP?\n\n" +
      "1. Gemini (with Google Search) proposes real companies that match your ICP: industry, country, size and offices.\n" +
      "2. Google (Serper, about one search per company) checks each one against your ICP, and only the ones with evidence of fitting are scanned.\n" +
      "3. Each shortlisted company's website is read and scored. If fewer than 10 fit, it searches again in new places (a few rounds at most) until 10 fit.\n\n" +
      "Companies already scanned, queued or found before are skipped, so nothing is paid for twice. Hunter is only asked for contacts on the ones that fit, once per company.\n\n" +
      "Continue?",
    );
    if (!ok) return;
    setPhase("searching");
    const r = await fetch("/api/discover", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ count: 10 }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setPhase("idle"); setToast({ msg: d.error || "Search failed", err: true }); return; }
    setToast({ msg: d.note });
    await refresh();
    if (d.queued > 0) await scanAndTopUp(d.runId); else setPhase("idle");
  }

  const busy = phase !== "idle";
  const c = st?.counts;
  const pending = !!st?.active && !busy;

  return (
    <div className="rounded-2xl border bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h3 className="text-xl">Find new companies</h3>
          <p className="mt-1 text-[13px] text-slate-600">
            One click searches the web and your tools for companies that fit your ICP, skips every company we already have, scans each new company&apos;s own website, and looks up contacts only for the ones that fit.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {pending && st?.run && <button onClick={() => scanAndTopUp(st.run!.id)} className="btn-secondary px-4 py-2 text-sm">Continue scanning</button>}
          {phase === "scanning" && <button onClick={() => { stop.current = true; }} className="btn-secondary px-4 py-2 text-sm">Stop after this step</button>}
          <button onClick={find} disabled={busy} className="btn-primary px-5 py-2.5 text-sm">
            {phase === "searching" ? "Searching…" : phase === "scanning" ? "Scanning…" : "Find 10 new companies"}
          </button>
        </div>
      </div>

      {st?.run && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600">
            <span>Shortlisted to scan: <b>{st.run.queued}</b></span>
            <span><b>{st.run.skippedKnown}</b> already known, skipped (no credits)</span>
            {c && <span><b>{c.scanned}</b> scanned</span>}
            {c && <span className="text-emerald-600"><b>{c.fit}</b> of {st.run.wanted} fit your ICP</span>}
            {c && c.waiting > 0 && <span><b>{c.waiting}</b> waiting</span>}
            {c && c.failed > 0 && <span className="text-rose-600"><b>{c.failed}</b> failed</span>}
            {st.credits && <span>Today: <b>{st.credits.hunter.credits}</b> Hunter credits, <b>{st.credits.serper.credits}</b> web searches</span>}
          </div>
          {st.run.note && <p className="text-xs text-slate-500">{st.run.note}</p>}
          <div className="flex flex-wrap gap-2 text-[11px] text-slate-600">
            {st.run.tools.map((t) => (
              <span key={t.tool} className="rounded-full border bg-slate-50 px-2 py-0.5" title={t.note ?? ""}>
                {TOOL_NAME[t.tool] ?? t.tool}: {toolText(t)}
              </span>
            ))}
          </div>
          {st.rows.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead><tr className="text-xs text-slate-500"><th className="py-1 pr-3 font-medium">Company</th><th className="pr-3 font-medium">Result</th><th className="pr-3 font-medium">Size</th><th className="pr-3 font-medium">Contacts</th></tr></thead>
                <tbody>
                  {st.rows.map((r) => {
                    const k = chip(r);
                    return (
                      <tr key={r.domain} className="border-t">
                        <td className="py-1.5 pr-3">
                          {r.company ? <button onClick={() => onOpen(r.company!.id)} className="text-left font-medium hover:underline">{r.company.name}</button> : <span className="font-medium">{r.domain}</span>}
                          <div className="break-all text-xs text-slate-400">{r.domain}</div>
                        </td>
                        <td className="pr-3"><span className={`rounded-full border px-2 py-0.5 text-xs ${k.cls}`} title={r.error ?? ""}>{k.text}</span></td>
                        <td className="pr-3 text-xs text-slate-600">{r.company?.employees != null ? `${r.company.employees.toLocaleString("en-US")} staff` : "–"}{r.company?.revenueUsdM != null ? ` · $${Math.round(r.company.revenueUsdM)}M` : ""}</td>
                        <td className="pr-3 text-xs text-slate-600">{r.company ? (r.company.contacts ? `${r.company.contacts}${r.company.drafted ? " · email drafted" : ""}` : r.company.fit === "shortlisted" ? "none found" : "not looked up") : "–"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
