"use client";
import { useCallback, useEffect, useMemo, useState } from "react";

interface Ev {
  id: string; title: string; vertical: string; eventType: string; startDate: string; endDate: string | null; city: string; state: string; isVirtual: boolean;
  organizer: string; registrationUrl: string; sourceUrl: string; icpFitScore: number; targetPersonas: string; recommendedPlay: string;
  competitorsPresent: string[]; status: string;
}
interface Data {
  events: Ev[]; counts: Record<string, number>; industries: { key: string; label: string }[]; types: string[];
  lastSyncedAt: string | null; syncNotes: { vertical: string; note: string }[]; dueIndustries: number; icsUrl: string | null;
}

const TYPE_LABEL: Record<string, string> = { flagship_conference: "Flagship conference", regional_seminar: "Regional seminar", pe_rollup_forum: "PE roll-up forum", meetup: "Meetup" };
const STATUS_TINT: Record<string, string> = { discovered: "bg-slate-100 text-slate-600 border-slate-200", shortlisted: "bg-amber-50 text-amber-700 border-amber-200", attending: "bg-emerald-50 text-emerald-700 border-emerald-200", dismissed: "bg-rose-50 text-rose-600 border-rose-200" };
const DAY = 86_400_000;
const day = (s: string) => s.slice(0, 10);
const fmtDate = (e: Ev) => {
  const f = (s: string) => new Date(s).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  return e.endDate && day(e.endDate) !== day(e.startDate) ? `${f(e.startDate)} to ${f(e.endDate)}` : f(e.startDate);
};
const where = (e: Ev) => (e.isVirtual ? "Virtual" : [e.city, e.state].filter(Boolean).join(", ") || "Location not stated");

function OutboundModal({ ev, onClose, setToast, onDone }: { ev: Ev; onClose: () => void; setToast: (t: { msg: string; err?: boolean }) => void; onDone: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ added: string[]; skipped: { domain: string; reason: string }[]; hook: string } | null>(null);
  async function go() {
    setBusy(true);
    const r = await fetch("/api/events/outbound", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ eventId: ev.id, domains: text }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setToast({ msg: d.error || "Could not queue them", err: true }); return; }
    setRes(d);
    setToast({ msg: `Queued ${d.added.length}; ${d.skipped.length} skipped. Use Step batch (Pipeline) to scan them.` });
    onDone();
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-xl">Seed pre-event outbound</h3>
        <p className="mt-1 text-sm text-slate-600">Paste the websites of companies attending or exhibiting at <b>{ev.title}</b>. They go straight into the scanner; the drafted email gets &quot;Attending/Exhibiting at {ev.title}{where(ev) ? ` (${where(ev)})` : ""}&quot; as its main hook.</p>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} placeholder={"example-cpa.com\nanother-firm.com"} className="mt-3 w-full rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-indigo-500" />
        <p className="mt-1 text-xs text-slate-500">One per line, or separated by commas or spaces. A company we already have is not scanned again (no credits); the event note is just added to it.</p>
        {res && (
          <div className="mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
            <div><b>{res.added.length}</b> queued: {res.added.join(", ") || "none"}</div>
            {res.skipped.length > 0 && <ul className="mt-1 list-disc pl-4">{res.skipped.map((s) => <li key={s.domain}>{s.domain}: {s.reason}</li>)}</ul>}
          </div>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <button onClick={onClose} className="btn-secondary px-4 py-2 text-sm">{res ? "Close" : "Cancel"}</button>
          <button onClick={go} disabled={busy || !text.trim()} className="btn-primary px-4 py-2 text-sm disabled:opacity-40">{busy ? "Queuing…" : "Queue for scanning"}</button>
        </div>
      </div>
    </div>
  );
}

function EventCard({ e, industries, onStatus, onSeed }: { e: Ev; industries: Data["industries"]; onStatus: (id: string, s: string) => void; onSeed: (e: Ev) => void }) {
  const vLabel = industries.find((i) => i.key === e.vertical)?.label ?? e.vertical;
  const pill = (s: string, label: string) => (
    <button onClick={() => onStatus(e.id, e.status === s ? "discovered" : s)} className={`rounded-full border px-3 py-1 text-xs font-medium transition ${e.status === s ? STATUS_TINT[s] : "bg-white text-slate-600 hover:bg-slate-50"}`}>{e.status === s ? `✓ ${label}` : label}</button>
  );
  return (
    <div className={`rounded-2xl border bg-white p-4 shadow-xs ${e.status === "dismissed" ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <a href={e.sourceUrl} target="_blank" rel="noreferrer" className="break-words text-base font-semibold text-ink hover:underline">{e.title}</a>
          <div className="mt-0.5 text-sm text-slate-600">{fmtDate(e)} · {where(e)} · {e.organizer}</div>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700" title="How well this event fits your ICP (type, region, topics, who goes)">Fit {e.icpFitScore}</span>
          <span className={`rounded-full border px-2 py-0.5 text-xs ${STATUS_TINT[e.status]}`}>{e.status}</span>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{vLabel}</span>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{TYPE_LABEL[e.eventType] ?? e.eventType}</span>
        {e.competitorsPresent.map((c) => <span key={c} className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-rose-700" title="Named on the event's own page">Competitor: {c}</span>)}
      </div>
      <p className="mt-2 text-sm text-slate-700"><b>Play:</b> {e.recommendedPlay}</p>
      <p className="mt-0.5 text-xs text-slate-500"><b>Personas:</b> {e.targetPersonas}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {pill("shortlisted", "Shortlist")}
        {pill("attending", "Mark Attending")}
        {pill("dismissed", "Dismiss")}
        <button onClick={() => onSeed(e)} className="btn-secondary ml-auto px-3 py-1.5 text-xs">Seed Pre-Event Outbound</button>
        <a href={e.registrationUrl} target="_blank" rel="noreferrer" className="text-xs text-indigo-600 hover:underline">Register / details ↗</a>
      </div>
    </div>
  );
}

export default function EventsTab({ setToast, onQueued }: { setToast: (t: { msg: string; err?: boolean }) => void; onQueued: () => Promise<void> | void }) {
  const [data, setData] = useState<Data | null>(null);
  const [view, setView] = useState<"calendar" | "timeline">("timeline");
  const [vertical, setVertical] = useState("all");
  const [type, setType] = useState("all");
  const [status, setStatus] = useState("all");
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)); });
  const [picked, setPicked] = useState<string | null>(null);
  const [hideVirtual, setHideVirtual] = useState(false);
  const [syncing, setSyncing] = useState<string | null>(null);
  const [seed, setSeed] = useState<Ev | null>(null);

  const load = useCallback(async () => {
    const qs = new URLSearchParams({ vertical, type, status });
    const r = await fetch(`/api/events?${qs}`, { cache: "no-store" });
    if (r.ok) setData(await r.json());
  }, [vertical, type, status]);
  useEffect(() => { load(); }, [load]);

  async function setEventStatus(id: string, s: string) {
    const r = await fetch("/api/events", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, status: s }) });
    if (r.ok) await load(); else setToast({ msg: "Could not update the event", err: true });
  }

  async function syncNow() {
    const since = new Date().toISOString(); // every industry not searched since this moment is due, so each press-step moves to the next one
    let saved = 0, updated = 0, tidyRemoved = 0, tidyMerged = 0;
    const dropped: Record<string, number> = {};
    try {
      for (let i = 0; i < 12; i++) {
        setSyncing(i === 0 ? "Searching…" : `Searching… (${i} done)`);
        const r = await fetch(`/api/events/auto-sync?chunk=1&wait=1&since=${encodeURIComponent(since)}`, { method: "POST" });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) { setToast({ msg: d.error || "Event sync failed", err: true }); return; }
        if (d.skipped) { setToast({ msg: d.skipped, err: true }); return; }
        tidyRemoved += d.tidied?.removed ?? 0; tidyMerged += d.tidied?.merged ?? 0;
        for (const s of d.synced ?? []) { saved += s.saved; updated += s.updated; for (const [k, v] of Object.entries(s.dropped as Record<string, number>)) dropped[k] = (dropped[k] ?? 0) + v; }
        await load();
        if (!d.remaining) break;
      }
      const why = Object.entries(dropped).map(([k, v]) => `${v} ${k}`).join("; ");
      setToast({ msg: `${saved} new event${saved === 1 ? "" : "s"}, ${updated} merged into existing.${tidyRemoved || tidyMerged ? ` Cleaned up: ${tidyRemoved} weak removed, ${tidyMerged} duplicates merged.` : ""}${why ? ` Not kept: ${why}.` : ""}` });
    } finally { setSyncing(null); await load(); }
  }

  async function copyLink() {
    if (!data?.icsUrl) { setToast({ msg: "The calendar link needs AUTH_SECRET to be set on the server.", err: true }); return; }
    try { await navigator.clipboard.writeText(data.icsUrl); setToast({ msg: "Calendar link copied. In Google Calendar: Other calendars, From URL. In Outlook: Add calendar, Subscribe from web." }); }
    catch { window.prompt("Copy this calendar link:", data.icsUrl); }
  }

  // In-person events first (then by date); "Hide Virtual" removes the virtual ones.
  const shown = useMemo(
    () => (data?.events ?? []).filter((e) => !(hideVirtual && e.isVirtual)).sort((a, b) => Number(a.isVirtual) - Number(b.isVirtual) || a.startDate.localeCompare(b.startDate)),
    [data, hideVirtual],
  );

  // Month grid
  const cells = useMemo(() => {
    const first = month.getTime();
    const startDow = new Date(first).getUTCDay();
    const dim = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0)).getUTCDate();
    const list: { date: Date | null }[] = [];
    for (let i = 0; i < startDow; i++) list.push({ date: null });
    for (let d = 1; d <= dim; d++) list.push({ date: new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), d)) });
    while (list.length % 7) list.push({ date: null });
    return list;
  }, [month]);
  const byDay = useMemo(() => {
    const m = new Map<string, Ev[]>();
    for (const e of shown) {
      const s = new Date(e.startDate).getTime();
      const end = e.endDate ? Math.min(new Date(e.endDate).getTime(), s + 13 * DAY) : s;
      for (let t = s; t <= end; t += DAY) { const k = new Date(t).toISOString().slice(0, 10); (m.get(k) ?? m.set(k, []).get(k)!).push(e); }
    }
    return m;
  }, [shown]);

  const sel = picked ? shown.find((e) => e.id === picked) : null;
  const sel2 = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500";

  return (
    <div className="min-h-0 flex-1 overflow-auto bg-slate-50 p-4">
      <div className="mx-auto max-w-6xl space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <h2 className="text-3xl">Events Calendar</h2>
            <p className="mt-1 text-[15px] text-slate-600">Upcoming conferences, association summits, PE roll-up forums and regional meetups for your ICP industries. Only events found by Google Search with a real, loading event page are kept.</p>
            <p className="mt-1 text-xs text-slate-500">
              {data?.lastSyncedAt ? `Last searched ${new Date(data.lastSyncedAt).toLocaleString()}.` : "Not searched yet."} {data && data.dueIndustries > 0 ? `${data.dueIndustries} industr${data.dueIndustries === 1 ? "y is" : "ies are"} due (weekly, one per call).` : "Everything is up to date."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={copyLink} className="btn-secondary px-4 py-2 text-sm" title="Subscribe to your shortlisted and attending events">Subscribe in Google Calendar / Outlook</button>
            <button onClick={syncNow} disabled={!!syncing} className="btn-primary px-4 py-2 text-sm">{syncing ?? "Sync Events Now"}</button>
          </div>
        </div>

        {data && data.syncNotes.length > 0 && <p className="rounded-xl border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">{data.syncNotes.map((n) => `${n.vertical}: ${n.note}`).join(" · ")}</p>}

        <div className="flex flex-wrap items-end gap-3">
          <div className="flex rounded-md border bg-white p-0.5 text-sm shadow-xs">
            {(["timeline", "calendar"] as const).map((v) => <button key={v} onClick={() => setView(v)} className={`rounded px-3 py-1 ${view === v ? "bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200" : "text-slate-600"}`}>{v === "calendar" ? "Monthly calendar" : "Upcoming timeline"}</button>)}
          </div>
          <label className="text-xs text-slate-500">Industry
            <select value={vertical} onChange={(e) => setVertical(e.target.value)} className={sel2 + " mt-1 w-44"}><option value="all">All industries</option>{data?.industries.map((i) => <option key={i.key} value={i.key}>{i.label}</option>)}</select>
          </label>
          <label className="text-xs text-slate-500">Event type
            <select value={type} onChange={(e) => setType(e.target.value)} className={sel2 + " mt-1 w-48"}><option value="all">All types</option>{data?.types.map((t) => <option key={t} value={t}>{TYPE_LABEL[t] ?? t}</option>)}</select>
          </label>
          <label className="text-xs text-slate-500">Status
            <select value={status} onChange={(e) => setStatus(e.target.value)} className={sel2 + " mt-1 w-44"}>
              <option value="all">All (hides dismissed)</option><option value="discovered">Discovered</option><option value="shortlisted">Shortlisted</option><option value="attending">Attending</option><option value="dismissed">Dismissed</option>
            </select>
          </label>
          <button onClick={() => setHideVirtual(!hideVirtual)} aria-pressed={hideVirtual} title="In-person events are always listed first. Turn this on to hide virtual-only events." className={`rounded-full border px-3 py-2 text-xs font-medium transition ${hideVirtual ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "bg-white text-slate-600 hover:bg-slate-50"}`}>{hideVirtual ? "✓ Virtual hidden" : "Hide Virtual"}</button>
          <div className="ml-auto text-xs text-slate-500">{data ? `${shown.length} shown · ${data.counts.shortlisted ?? 0} shortlisted · ${data.counts.attending ?? 0} attending` : ""}</div>
        </div>

        {data && shown.length === 0 && (
          <div className="rounded-2xl border border-dashed bg-white p-8 text-center text-sm text-slate-600">
            {hideVirtual && (data?.events.length ?? 0) > 0 ? "Only virtual events match these filters. Turn off Hide Virtual to see them." : <>No events here yet. Press <b>Sync Events Now</b> to search for upcoming events in your ICP industries (it uses Gemini with Google Search; no Serper or Hunter credits).</>}
          </div>
        )}

        {data && shown.length > 0 && view === "timeline" && (
          <div className="space-y-3">
            {shown.map((e) => <EventCard key={e.id} e={e} industries={data.industries} onStatus={setEventStatus} onSeed={setSeed} />)}
          </div>
        )}

        {data && view === "calendar" && shown.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <button onClick={() => setMonth(new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() - 1, 1)))} className="btn-secondary px-3 py-1.5 text-sm">← Previous</button>
              <h3 className="text-lg font-semibold">{month.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}</h3>
              <button onClick={() => setMonth(new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 1)))} className="btn-secondary px-3 py-1.5 text-sm">Next →</button>
            </div>
            <div className="grid grid-cols-7 gap-px overflow-hidden rounded-2xl border bg-slate-200 text-xs">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <div key={d} className="bg-slate-50 px-2 py-1 font-medium text-slate-500">{d}</div>)}
              {cells.map((c, i) => {
                const evs = c.date ? byDay.get(c.date.toISOString().slice(0, 10)) ?? [] : [];
                return (
                  <div key={i} className="min-h-[92px] bg-white p-1">
                    {c.date && <div className="text-[11px] text-slate-400">{c.date.getUTCDate()}</div>}
                    {evs.slice(0, 3).map((e) => (
                      <button key={e.id} onClick={() => setPicked(e.id)} title={e.title} className={`mt-0.5 block w-full truncate rounded border px-1 py-0.5 text-left text-[11px] ${STATUS_TINT[e.status]} ${picked === e.id ? "ring-2 ring-indigo-400" : ""}`}>{e.title}</button>
                    ))}
                    {evs.length > 3 && <div className="mt-0.5 text-[11px] text-slate-400">+{evs.length - 3} more</div>}
                  </div>
                );
              })}
            </div>
            {sel ? <EventCard e={sel} industries={data.industries} onStatus={setEventStatus} onSeed={setSeed} /> : <p className="text-center text-xs text-slate-500">Click an event to see its details and actions.</p>}
          </div>
        )}
      </div>
      {seed && <OutboundModal ev={seed} onClose={() => setSeed(null)} setToast={setToast} onDone={() => onQueued()} />}
    </div>
  );
}
