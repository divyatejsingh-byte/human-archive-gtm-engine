"use client";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useDemo } from "./demo-context";
import legalData from "@/lib/demo/legal-events.json";
import { demoFitScore, isOver, priorityOf, topRecommended, type DemoEventRecord, type Priority } from "@/lib/event-priority";

interface Evidence { quote: string; url: string }
interface Ev {
  id: string; title: string; vertical: string; eventType: string; startDate: string; endDate: string | null; city: string; state: string; isVirtual: boolean;
  organizer: string; registrationUrl: string; sourceUrl: string; icpFitScore: number; targetPersonas: string; recommendedPlay: string;
  competitorsPresent: string[]; status: string; evidence?: Evidence;
}
interface Data {
  events: Ev[]; counts: Record<string, number>; industries: { key: string; label: string }[]; types: string[]; now?: string;
  pipeline?: { total: number; us: number; hotStates: string[] };
  lastSyncedAt: string | null; syncNotes: { vertical: string; note: string }[]; dueIndustries: number; icsUrl: string | null;
}
interface Journal { name: string; publisher: string; url: string; whatItCovers: string; audience: string; evidence?: Evidence }

const LEGAL = legalData as unknown as { events: DemoEventRecord[]; journals: Journal[] };

const TYPE_LABEL: Record<string, string> = { flagship_conference: "Flagship conference", regional_seminar: "Regional seminar", pe_rollup_forum: "PE roll-up forum", meetup: "Meetup", cle: "CLE session", webinar: "Webinar" };
const P_LABEL: Record<Priority, string> = { P1: "P1", P2: "P2", P3: "P3" };
const P_CLASS: Record<Priority, string> = { P1: "pill pill-brand", P2: "pill pill-warn", P3: "pill pill-neutral" };
const P_MEANING: Record<Priority, string> = {
  P1: "Go: an in-person US event that matches your ideal customers and is soon or where your pipeline is.",
  P2: "Consider: in-person in the US, but a weaker match or further away.",
  P3: "Low priority: online, outside the US, or a weak match.",
};

const day = (s: string) => s.slice(0, 10);
const fmtOne = (s: string) => new Date(s).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const fmtDate = (e: Ev) => (e.endDate && day(e.endDate) !== day(e.startDate) ? `${fmtOne(e.startDate)} to ${fmtOne(e.endDate)}` : fmtOne(e.startDate));
const where = (e: Ev) => (e.isVirtual ? "Online" : [e.city, e.state].filter(Boolean).join(", ") || "Location not stated");
const safeUrl = (u: string | undefined | null) => (u && /^https?:\/\//i.test(u) ? u : "");
const regUrl = (e: Ev) => safeUrl(e.registrationUrl) || safeUrl(e.sourceUrl);

/** Demo record -> the same row shape the live API returns. */
function fromDemo(r: DemoEventRecord, i: number): Ev {
  const personas = Array.isArray(r.targetPersonas) ? r.targetPersonas.join(", ") : String(r.targetPersonas ?? "");
  return {
    id: `demo-${i}`, title: r.title, vertical: "legal", eventType: r.eventType, startDate: r.startDate, endDate: r.endDate ?? null, city: r.city ?? "", state: r.state ?? "",
    isVirtual: !!r.isVirtual, organizer: r.organizer ?? "", registrationUrl: r.registrationUrl, sourceUrl: r.sourceUrl, icpFitScore: demoFitScore(r.eventType, r.targetPersonas, !!r.isVirtual),
    targetPersonas: personas, recommendedPlay: "", competitorsPresent: [], status: "discovered", evidence: r.evidence,
  };
}

/** A small (i)-style hint. Opens on hover or keyboard focus; the content can hold a link. */
function Tip({ label, children, align = "left" }: { label: ReactNode; children: ReactNode; align?: "left" | "right" }) {
  return (
    <span className="group relative inline-flex">
      <span tabIndex={0} className="cursor-help rounded text-xs text-meta underline decoration-dotted underline-offset-2 outline-none focus-visible:ring-1 focus-visible:ring-indigo-400">{label}</span>
      <span role="tooltip" className={`invisible absolute top-full z-30 w-72 pt-1.5 group-focus-within:visible group-hover:visible ${align === "right" ? "right-0" : "left-0"}`}>
        <span className="card block p-3 text-xs font-normal normal-case leading-relaxed text-body">{children}</span>
      </span>
    </span>
  );
}

function EvidenceTip({ ev, label, align }: { ev: Evidence; label: string; align?: "left" | "right" }) {
  return (
    <Tip label={label} align={align}>
      <span className="block">&ldquo;{ev.quote}&rdquo;</span>
      {safeUrl(ev.url) && <a href={safeUrl(ev.url)} target="_blank" rel="noreferrer" className="mt-1.5 block text-indigo-600 hover:underline">Open the source</a>}
    </Tip>
  );
}

function PBadge({ p }: { p: Priority }) {
  return <span className={P_CLASS[p]} title={P_MEANING[p]}>{P_LABEL[p]}</span>;
}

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" onClick={onClose}>
      <div className="card w-full max-w-lg p-6" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-xl">Reach out before the event</h3>
        <p className="mt-1 text-sm text-slate-600">Paste the websites of companies attending or exhibiting at <span className="font-medium text-ink">{ev.title}</span>. They go straight into the scanner, and the drafted email opens with &quot;Attending/Exhibiting at {ev.title}{where(ev) ? ` (${where(ev)})` : ""}&quot;.</p>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} placeholder={"example-cpa.com\nanother-firm.com"} className="mt-3 w-full rounded-lg border bg-transparent p-3 text-sm text-ink outline-none focus:border-indigo-500" />
        <p className="mt-1 text-xs text-meta">One per line, or separated by commas or spaces. A company we already have is not scanned again (no credits); the event note is just added to it.</p>
        {res && (
          <div className="mt-3 rounded-lg bg-slate-100 p-3 text-xs text-body">
            <div>{res.added.length} queued: {res.added.join(", ") || "none"}</div>
            {res.skipped.length > 0 && <ul className="mt-1 list-disc pl-4">{res.skipped.map((s) => <li key={s.domain}>{s.domain}: {s.reason}</li>)}</ul>}
          </div>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <button onClick={onClose} className="btn-secondary px-4 py-2 text-sm">{res ? "Close" : "Cancel"}</button>
          <button onClick={go} disabled={busy || !text.trim()} className="btn-primary px-4 py-2 text-sm">{busy ? "Queuing…" : "Queue for scanning"}</button>
        </div>
      </div>
    </div>
  );
}

function EventRow({ e, p, industries, canSeed, onStatus, onSeed }: { e: Ev; p: Priority; industries: Data["industries"]; canSeed: boolean; onStatus: (id: string, s: string) => void; onSeed: (e: Ev) => void }) {
  const [open, setOpen] = useState(false);
  const vLabel = industries.find((i) => i.key === e.vertical)?.label ?? (e.vertical === "legal" ? "Legal" : e.vertical);
  const reg = regUrl(e);
  const toggle = (s: string, label: string) => (
    <button onClick={() => onStatus(e.id, e.status === s ? "discovered" : s)} aria-pressed={e.status === s} className={`btn-secondary px-3 py-1.5 text-xs ${e.status === s ? "!bg-slate-100 !text-ink" : ""}`}>{e.status === s ? `${label} (on)` : label}</button>
  );
  return (
    <li className={`px-5 py-4 ${e.status === "dismissed" ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="w-28 shrink-0 text-sm text-slate-600">{fmtDate(e)}</div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <a href={safeUrl(e.sourceUrl) || reg || undefined} target="_blank" rel="noreferrer" className="break-words font-medium text-ink hover:underline">{e.title}</a>
            <PBadge p={p} />
            {e.status === "attending" && <span className="pill pill-ok">Attending</span>}
            {e.status === "shortlisted" && <span className="pill pill-neutral">Shortlisted</span>}
            {e.status === "dismissed" && <span className="pill pill-neutral">Dismissed</span>}
            {e.evidence && <EvidenceTip ev={e.evidence} label="Verified record" />}
          </div>
          <div className="mt-0.5 text-sm text-slate-600">{where(e)} · {e.organizer} · Fit {e.icpFitScore}
            {" "}<Tip label="(i)"><span className="block">Fit score: how well this event matches your ideal customers (type of event, place, topics and who attends). Higher is better.</span></Tip>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {toggle("attending", "Attending")}
          {toggle("dismissed", "Dismiss")}
          <button onClick={() => setOpen(!open)} aria-expanded={open} className="btn-secondary px-3 py-1.5 text-xs">{open ? "Hide details" : "Details"}</button>
        </div>
      </div>
      {open && (
        <div className="mt-3 space-y-2 rounded-lg bg-slate-50 p-4 text-sm text-body">
          <p><span className="font-medium text-ink">Type:</span> {TYPE_LABEL[e.eventType] ?? e.eventType}{vLabel ? ` · ${vLabel}` : ""}</p>
          {e.targetPersonas && <p><span className="font-medium text-ink">Who goes:</span> {e.targetPersonas}</p>}
          {e.recommendedPlay && <p><span className="font-medium text-ink">Suggested approach:</span> {e.recommendedPlay}</p>}
          {e.competitorsPresent.length > 0 && <p><span className="font-medium text-ink">Competitors named on the event page:</span> {e.competitorsPresent.join(", ")}</p>}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            {e.status !== "shortlisted" && e.status !== "attending" && <button onClick={() => onStatus(e.id, "shortlisted")} className="btn-secondary px-3 py-1.5 text-xs">Shortlist</button>}
            {canSeed && <button onClick={() => onSeed(e)} className="btn-secondary px-3 py-1.5 text-xs">Reach out before the event</button>}
            {reg && <a href={reg} target="_blank" rel="noreferrer" className="text-xs text-indigo-600 hover:underline">Register or see details</a>}
          </div>
        </div>
      )}
    </li>
  );
}

export default function EventsTab({ setToast, onQueued }: { setToast: (t: { msg: string; err?: boolean }) => void; onQueued: () => Promise<void> | void }) {
  const { demo } = useDemo();
  const [data, setData] = useState<Data | null>(null);
  const [demoStatus, setDemoStatus] = useState<Record<string, string>>({});
  const [vertical, setVertical] = useState("all");
  const [type, setType] = useState("all");
  const [status, setStatus] = useState("all");
  const [prio, setPrio] = useState<"all" | Priority>("all");
  const [hideVirtual, setHideVirtual] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [showSync, setShowSync] = useState(false);
  const [syncing, setSyncing] = useState<string | null>(null);
  const [seed, setSeed] = useState<Ev | null>(null);
  const [mountedAt] = useState(() => new Date());

  const load = useCallback(async () => {
    if (demo) return;
    const qs = new URLSearchParams({ vertical, type, status });
    const r = await fetch(`/api/events?${qs}`, { cache: "no-store" });
    if (r.ok) setData(await r.json());
  }, [demo, vertical, type, status]);
  useEffect(() => { load(); }, [load]);

  async function setEventStatus(id: string, s: string) {
    if (demo) { setDemoStatus((m) => ({ ...m, [id]: s })); return; }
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

  const now = useMemo(() => (data?.now ? new Date(data.now) : mountedAt), [data?.now, mountedAt]);
  const ctx = useMemo(() => ({ now, hotStates: data?.pipeline?.hotStates ?? [] }), [now, data?.pipeline?.hotStates]);
  const industries = data?.industries ?? [];

  const demoEvents = useMemo(() => LEGAL.events.map(fromDemo), []);
  const all: Ev[] = useMemo(() => {
    if (!demo) return data?.events ?? [];
    return demoEvents.map((e) => ({ ...e, status: demoStatus[e.id] ?? e.status }))
      .filter((e) => (vertical === "all" || e.vertical === vertical) && (type === "all" || e.eventType === type) && (status === "all" ? e.status !== "dismissed" : e.status === status));
  }, [demo, data, demoEvents, demoStatus, vertical, type, status]);
  const types = demo ? Array.from(new Set(demoEvents.map((e) => e.eventType))) : data?.types ?? [];

  const withP = useMemo(() => all.map((e) => ({ e, p: priorityOf(e, ctx) })), [all, ctx]);
  const top = useMemo(() => topRecommended(all, 3, ctx), [all, ctx]);
  const pCount = useMemo(() => ({ P1: withP.filter((x) => x.p === "P1").length, P2: withP.filter((x) => x.p === "P2").length, P3: withP.filter((x) => x.p === "P3").length }), [withP]);

  // In-person first within a group, then by date. Finished events drop to the bottom.
  const shown = useMemo(
    () => withP.filter((x) => (prio === "all" || x.p === prio) && !(hideVirtual && x.e.isVirtual))
      .sort((a, b) => a.p.localeCompare(b.p) || Number(isOver(a.e, now)) - Number(isOver(b.e, now)) || b.e.icpFitScore - a.e.icpFitScore || a.e.startDate.localeCompare(b.e.startDate)),
    [withP, prio, hideVirtual, now],
  );

  const legalWebinars = useMemo(
    () => all.filter((e) => e.vertical === "legal" && e.isVirtual && e.status !== "dismissed" && !isOver(e, now)).sort((a, b) => a.startDate.localeCompare(b.startDate)),
    [all, now],
  );
  const journals = (LEGAL.journals ?? []).filter((j) => safeUrl(j.url));

  const loading = !demo && !data;
  const sel = "w-full rounded-lg border bg-transparent px-3 py-2 text-sm text-ink outline-none focus:border-indigo-500";

  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <div className="page space-y-8">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="eyebrow">Step 05</div>
            <h1 className="page-title mt-1">Events &amp; Seminars</h1>
            <p className="page-lead">Decide which events are worth a seat. We rank them by where they are and how closely the audience matches your ideal customers.</p>
          </div>
          {!demo && (
            <div className="flex flex-wrap gap-2">
              <button onClick={copyLink} className="btn-secondary px-4 py-2 text-sm" title="Adds your shortlisted and attending events to Google Calendar or Outlook">Add to my calendar</button>
              <button onClick={syncNow} disabled={!!syncing} className="btn-primary px-4 py-2 text-sm">{syncing ?? "Find new events"}</button>
            </div>
          )}
        </header>

        {/* 1. Top 3 */}
        <section aria-labelledby="top3">
          <h2 id="top3" className="text-lg">Top 3 recommended events</h2>
          <p className="mt-1 text-sm text-slate-600">In-person US events that fit best, soonest first among equals.</p>
          {loading ? <p className="mt-4 text-sm text-meta">Loading events…</p> : top.length === 0 ? (
            <div className="card mt-4 border-dashed p-6 text-sm text-slate-600">
              {demo ? "No verified in-person events are in the demo record yet." : <>No strong in-person US events yet. Press <span className="font-medium text-ink">Find new events</span> to search your industries.</>}
            </div>
          ) : (
            <div className="mt-4 grid gap-4 md:grid-cols-3">
              {top.map(({ event: e, priority, why }) => (
                <article key={e.id} className="card flex flex-col gap-3 p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm text-slate-600">{fmtDate(e)}</span>
                    <PBadge p={priority} />
                  </div>
                  <div>
                    <a href={safeUrl(e.sourceUrl) || regUrl(e) || undefined} target="_blank" rel="noreferrer" className="break-words font-medium text-ink hover:underline">{e.title}</a>
                    <div className="mt-0.5 text-sm text-slate-600">{where(e)}</div>
                  </div>
                  <p className="text-sm text-body">{why}</p>
                  <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                    {regUrl(e) ? <a href={regUrl(e)} target="_blank" rel="noreferrer" className="text-sm font-medium text-indigo-600 hover:underline">Register</a> : <span className="text-sm text-meta">No link yet</span>}
                    {e.evidence && <EvidenceTip ev={e.evidence} label="Verified record" />}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* 2. All events */}
        <section aria-labelledby="all-events">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="all-events" className="text-lg">All upcoming events</h2>
              <p className="mt-1 text-sm text-slate-600">P1 is worth planning for now, P2 is worth a look, P3 is low priority.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div role="group" aria-label="Filter by priority" className="flex rounded-lg border p-0.5 text-sm">
                {(["all", "P1", "P2", "P3"] as const).map((k) => (
                  <button key={k} onClick={() => setPrio(k)} aria-pressed={prio === k} className={`rounded-md px-3 py-1 ${prio === k ? "bg-slate-100 font-medium text-ink" : "text-slate-600 hover:text-ink"}`}>
                    {k === "all" ? `All (${withP.length})` : `${k} (${pCount[k]})`}
                  </button>
                ))}
              </div>
              <button onClick={() => setHideVirtual(!hideVirtual)} aria-pressed={hideVirtual} title="Online-only events are listed after in-person ones. Turn this on to hide them." className={`btn-secondary px-3 py-1.5 text-sm ${hideVirtual ? "!bg-slate-100" : ""}`}>{hideVirtual ? "Online events hidden" : "Hide online events"}</button>
              <button onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters} className="btn-secondary px-3 py-1.5 text-sm">{showFilters ? "Fewer filters" : "More filters"}</button>
            </div>
          </div>

          {showFilters && (
            <div className="card mt-4 grid gap-4 p-4 sm:grid-cols-3">
              <label className="text-xs text-meta">Industry
                <select value={vertical} onChange={(e) => setVertical(e.target.value)} className={sel + " mt-1"}><option value="all">All industries</option>{(demo ? [{ key: "legal", label: "Legal" }] : industries).map((i) => <option key={i.key} value={i.key}>{i.label}</option>)}</select>
              </label>
              <label className="text-xs text-meta">Event type
                <select value={type} onChange={(e) => setType(e.target.value)} className={sel + " mt-1"}><option value="all">All types</option>{types.map((t) => <option key={t} value={t}>{TYPE_LABEL[t] ?? t}</option>)}</select>
              </label>
              <label className="text-xs text-meta">Your decision
                <select value={status} onChange={(e) => setStatus(e.target.value)} className={sel + " mt-1"}>
                  <option value="all">Open (hides dismissed)</option><option value="discovered">Not decided</option><option value="shortlisted">Shortlisted</option><option value="attending">Attending</option><option value="dismissed">Dismissed</option>
                </select>
              </label>
            </div>
          )}

          {!demo && data && (
            <div className="mt-3 text-xs text-meta">
              {data.counts.shortlisted ?? 0} shortlisted · {data.counts.attending ?? 0} attending ·{" "}
              <button onClick={() => setShowSync(!showSync)} aria-expanded={showSync} className="underline decoration-dotted underline-offset-2 hover:text-ink">{showSync ? "Hide search details" : "Search details"}</button>
              {showSync && (
                <div className="card mt-2 space-y-1 p-3 text-xs text-slate-600">
                  <p>{data.lastSyncedAt ? `Last searched ${new Date(data.lastSyncedAt).toLocaleString()}.` : "Not searched yet."} {data.dueIndustries > 0 ? `${data.dueIndustries} industr${data.dueIndustries === 1 ? "y is" : "ies are"} due for a weekly search.` : "Everything is up to date."}</p>
                  <p>Only events found through Google Search with a real, loading event page are kept.</p>
                  {data.syncNotes.length > 0 && <p>{data.syncNotes.map((n) => `${n.vertical}: ${n.note}`).join(" · ")}</p>}
                </div>
              )}
            </div>
          )}

          {loading ? <p className="mt-4 text-sm text-meta">Loading events…</p> : shown.length === 0 ? (
            <div className="card mt-4 border-dashed p-8 text-center text-sm text-slate-600">
              {withP.length > 0 ? "No events match these filters. Try All, or turn off Hide online events." : demo ? "No verified events are in the demo record yet." : <>No events here yet. Press <span className="font-medium text-ink">Find new events</span> to search upcoming events in your industries.</>}
            </div>
          ) : (
            <ul className="card mt-4 divide-y">
              {shown.map(({ e, p }) => <EventRow key={e.id} e={e} p={p} industries={industries} canSeed={!demo} onStatus={setEventStatus} onSeed={setSeed} />)}
            </ul>
          )}
        </section>

        {/* 3. Legal journals & lawyer webinars */}
        <section aria-labelledby="legal-media">
          <h2 id="legal-media" className="text-lg">Legal journals &amp; lawyer webinars</h2>
          <p className="mt-1 text-sm text-slate-600">Where law-firm marketing and operations leaders read and learn. Useful for sponsorship, guest articles and who to follow.</p>

          <h3 className="mt-5 text-sm font-medium text-ink">Upcoming online sessions for lawyers</h3>
          {legalWebinars.length === 0 ? (
            <p className="card mt-2 border-dashed p-5 text-sm text-slate-600">{demo ? "No verified online sessions are in the demo record yet." : "No upcoming online sessions for legal audiences have been found yet."}</p>
          ) : (
            <ul className="card mt-2 divide-y">
              {legalWebinars.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
                  <span className="w-28 shrink-0 text-sm text-slate-600">{fmtDate(e)}</span>
                  <div className="min-w-0 flex-1 text-sm">
                    <a href={safeUrl(e.sourceUrl) || regUrl(e) || undefined} target="_blank" rel="noreferrer" className="font-medium text-ink hover:underline">{e.title}</a>
                    <span className="text-slate-600"> · {e.organizer}</span>
                  </div>
                  {e.evidence && <EvidenceTip ev={e.evidence} label="Verified record" />}
                  {regUrl(e) && <a href={regUrl(e)} target="_blank" rel="noreferrer" className="text-sm text-indigo-600 hover:underline">Register</a>}
                </li>
              ))}
            </ul>
          )}

          <h3 className="mt-6 text-sm font-medium text-ink">Journals and newsletters</h3>
          {journals.length === 0 ? (
            <p className="card mt-2 border-dashed p-5 text-sm text-slate-600">No journals are listed yet.</p>
          ) : (
            <ul className="card mt-2 divide-y">
              {journals.map((j) => (
                <li key={j.url} className="flex flex-wrap items-start gap-x-4 gap-y-1 px-5 py-3">
                  <div className="min-w-0 flex-1 text-sm">
                    <a href={safeUrl(j.url)} target="_blank" rel="noreferrer" className="font-medium text-ink hover:underline">{j.name}</a>
                    <span className="text-slate-600"> · {j.publisher}</span>
                    <p className="mt-0.5 text-slate-600">{j.whatItCovers}{j.audience ? ` Read by ${j.audience}.` : ""}</p>
                  </div>
                  {j.evidence && <EvidenceTip ev={j.evidence} label="Why listed" align="right" />}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {seed && <OutboundModal ev={seed} onClose={() => setSeed(null)} setToast={setToast} onDone={() => onQueued()} />}
    </div>
  );
}
