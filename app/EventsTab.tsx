"use client";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useDemo } from "./demo-context";
import legalData from "@/lib/demo/legal-events.json";
import { demoFitScore, friendlyWhy, isOver, priorityOf, PRIORITY_HELP, PRIORITY_LABEL, PRIORITY_SHORT, topRecommended, type DemoEventRecord, type Priority } from "@/lib/event-priority";
import { useEscape } from "./useEscape";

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
/** Ribbon colours: P1 is the full step colour, P2 a soft tint, P3 neutral. */
const P_RIBBON: Record<Priority, string> = { P1: "bg-accent text-white", P2: "bg-tint text-accent-text", P3: "bg-slate-100 text-slate-600" };

const day = (s: string) => s.slice(0, 10);
const fmtOne = (s: string) => new Date(s).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const fmtDate = (e: Ev) => (e.endDate && day(e.endDate) !== day(e.startDate) ? `${fmtOne(e.startDate)} to ${fmtOne(e.endDate)}` : fmtOne(e.startDate));
const where = (e: Ev) => (e.isVirtual ? "Online" : [e.city, e.state].filter(Boolean).join(", ") || "Location not stated");
const safeUrl = (u: string | undefined | null) => (u && /^https?:\/\//i.test(u) ? u : "");
const regUrl = (e: Ev) => safeUrl(e.registrationUrl) || safeUrl(e.sourceUrl);
const monthOf = (s: string) => new Date(s).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
const dayOf = (s: string) => new Date(s).toLocaleDateString("en-US", { day: "numeric", timeZone: "UTC" });
const matchWord = (n: number) => (n >= 75 ? "Strong match" : n >= 50 ? "Good match" : "Light match");

/** Demo record -> the same row shape the live API returns. */
function fromDemo(r: DemoEventRecord, i: number): Ev {
  const personas = Array.isArray(r.targetPersonas) ? r.targetPersonas.join(", ") : String(r.targetPersonas ?? "");
  return {
    id: `demo-${i}`, title: r.title, vertical: "legal", eventType: r.eventType, startDate: r.startDate, endDate: r.endDate ?? null, city: r.city ?? "", state: r.state ?? "",
    isVirtual: !!r.isVirtual, organizer: r.organizer ?? "", registrationUrl: r.registrationUrl, sourceUrl: r.sourceUrl, icpFitScore: demoFitScore(r.eventType, r.targetPersonas, !!r.isVirtual),
    targetPersonas: personas, recommendedPlay: "", competitorsPresent: [], status: "discovered", evidence: r.evidence,
  };
}

/** Big month + day block. */
function DateBlock({ start, size = "lg" }: { start: string; size?: "lg" | "sm" }) {
  const big = size === "lg";
  return (
    <div className={`flex shrink-0 flex-col items-center justify-center rounded-2xl bg-tint text-accent-text ${big ? "h-20 w-20" : "h-14 w-14"}`} aria-hidden="true">
      <span className={`font-semibold uppercase tracking-wide ${big ? "text-xs" : "text-[10px]"}`}>{monthOf(start)}</span>
      <span className={`font-semibold leading-none text-ink ${big ? "mt-0.5 text-3xl" : "text-xl"}`}>{dayOf(start)}</span>
    </div>
  );
}

/** A small hint. Opens on hover or keyboard focus; the content can hold a link. */
function Tip({ label, children, align = "left" }: { label: ReactNode; children: ReactNode; align?: "left" | "right" }) {
  return (
    <span className="group relative inline-flex">
      <span tabIndex={0} className="cursor-help rounded text-xs text-meta underline decoration-dotted underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-accent">{label}</span>
      <span role="tooltip" className={`invisible absolute top-full z-30 w-72 pt-1.5 group-focus-within:visible group-hover:visible ${align === "right" ? "right-0" : "left-0"}`}>
        <span className="card block p-3 text-xs font-normal normal-case leading-relaxed text-body shadow-lift">{children}</span>
      </span>
    </span>
  );
}

function EvidenceTip({ ev, label, align }: { ev: Evidence; label: string; align?: "left" | "right" }) {
  return (
    <Tip label={label} align={align}>
      <span className="block">&ldquo;{ev.quote}&rdquo;</span>
      {safeUrl(ev.url) && <a href={safeUrl(ev.url)} target="_blank" rel="noreferrer" className="mt-1.5 block text-accent-text hover:underline">Open the source</a>}
    </Tip>
  );
}

function PBadge({ p }: { p: Priority }) {
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${P_RIBBON[p]}`} title={PRIORITY_HELP[p]}>{PRIORITY_LABEL[p]}</span>;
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
    if (!r.ok) { setToast({ msg: d.error || "Could not add those firms", err: true }); return; }
    setRes(d);
    setToast({ msg: `Added ${d.added.length}; ${d.skipped.length} skipped. They are being read now, so check Target Pipeline for them.` });
    onDone();
  }
  useEscape(true, onClose);
  return (
    <div role="dialog" aria-modal="true" aria-label="Add firms attending this event" className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="card w-full max-w-lg p-6 shadow-lift" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-xl">Invite shortlisted firms</h3>
        <p className="mt-1 text-sm text-slate-600">Paste the websites of firms attending or exhibiting at <span className="font-medium text-ink">{ev.title}</span>. We read each website, and the email we write for them opens with &quot;Attending/Exhibiting at {ev.title}{where(ev) ? ` (${where(ev)})` : ""}&quot;. You still review and approve every email before it goes out.</p>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} placeholder={"example-cpa.com\nanother-firm.com"} className="mt-3 w-full rounded-xl border bg-transparent p-3 text-sm text-ink outline-none" />
        <p className="mt-1 text-xs text-meta">One per line, or separated by commas or spaces. A company we already know about is skipped, and the event note is just added to it.</p>
        {res && (
          <div className="mt-3 rounded-xl bg-tint p-3 text-xs text-body">
            <div>{res.added.length} added: {res.added.join(", ") || "none"}</div>
            {res.skipped.length > 0 && <ul className="mt-1 list-disc pl-4">{res.skipped.map((s) => <li key={s.domain}>{s.domain}: {s.reason}</li>)}</ul>}
          </div>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <button onClick={onClose} className="btn-secondary px-4 py-2 text-sm">{res ? "Close" : "Cancel"}</button>
          <button onClick={go} disabled={busy || !text.trim()} className="btn-accent px-4 py-2 text-sm">{busy ? "Adding…" : "Add these firms"}</button>
        </div>
      </div>
    </div>
  );
}

function EventRow({ e, p, industries, onStatus, onInvite }: { e: Ev; p: Priority; industries: Data["industries"]; onStatus: (id: string, s: string) => void; onInvite: (e: Ev) => void }) {
  const [open, setOpen] = useState(false);
  const vLabel = industries.find((i) => i.key === e.vertical)?.label ?? (e.vertical === "legal" ? "Legal" : e.vertical);
  const reg = regUrl(e);
  const toggle = (s: string, label: string) => (
    <button onClick={() => onStatus(e.id, e.status === s ? "discovered" : s)} aria-pressed={e.status === s} className={`px-3 py-1.5 text-xs ${e.status === s ? "btn-tint" : "btn-secondary"}`}>{e.status === s ? `${label} (on)` : label}</button>
  );
  return (
    <li className={`px-5 py-4 ${e.status === "dismissed" ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <DateBlock start={e.startDate} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <a href={safeUrl(e.sourceUrl) || reg || undefined} target="_blank" rel="noreferrer" className="break-words font-medium text-ink hover:underline">{e.title}</a>
            <PBadge p={p} />
            {e.status === "attending" && <span className="pill pill-ok">Attending</span>}
            {e.status === "shortlisted" && <span className="pill pill-step">Shortlisted</span>}
            {e.status === "dismissed" && <span className="pill pill-neutral">Dismissed</span>}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
            <span>{fmtDate(e)}</span><span aria-hidden="true">·</span><span>{where(e)}</span>{e.organizer && <><span aria-hidden="true">·</span><span>{e.organizer}</span></>}
            <span aria-hidden="true">·</span>
            <Tip label={matchWord(e.icpFitScore)}><span className="block">How well this event matches your ideal customers: the type of event, where it is, the topics and who attends.</span></Tip>
            {e.evidence && <EvidenceTip ev={e.evidence} label="See the source" />}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {toggle("attending", "Attending")}
          {toggle("dismissed", "Dismiss")}
          <button onClick={() => setOpen(!open)} aria-expanded={open} className="btn-secondary px-3 py-1.5 text-xs">{open ? "Hide details" : "Details"}</button>
        </div>
      </div>
      {open && (
        <div className="mt-3 space-y-2 rounded-2xl bg-tint p-4 text-sm text-body">
          <p><span className="font-medium text-ink">Type:</span> {TYPE_LABEL[e.eventType] ?? e.eventType}{vLabel ? ` · ${vLabel}` : ""}</p>
          {e.targetPersonas && <p><span className="font-medium text-ink">Who goes:</span> {e.targetPersonas}</p>}
          {e.recommendedPlay && <p><span className="font-medium text-ink">Suggested approach:</span> {e.recommendedPlay}</p>}
          {e.competitorsPresent.length > 0 && <p><span className="font-medium text-ink">Competitors named on the event page:</span> {e.competitorsPresent.join(", ")}</p>}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            {e.status !== "shortlisted" && e.status !== "attending" && <button onClick={() => onStatus(e.id, "shortlisted")} className="btn-secondary px-3 py-1.5 text-xs">Shortlist</button>}
            <button onClick={() => onInvite(e)} className="btn-accent px-3 py-1.5 text-xs">Invite Shortlisted Firms</button>
            {reg && <a href={reg} target="_blank" rel="noreferrer" className="text-xs font-medium text-accent-text hover:underline">Register or see details</a>}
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

  /** Live: open the reach-out flow. Demo: no network call, just a friendly note. */
  function invite(e: Ev) {
    if (demo) { setToast({ msg: `Demo: this would invite your shortlisted firms to ${e.title}. Nothing is sent.` }); return; }
    setSeed(e);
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
        if (!r.ok) { setToast({ msg: d.error || "Could not find new events", err: true }); return; }
        if (d.skipped) { setToast({ msg: d.skipped, err: true }); return; }
        tidyRemoved += d.tidied?.removed ?? 0; tidyMerged += d.tidied?.merged ?? 0;
        for (const s of d.synced ?? []) { saved += s.saved; updated += s.updated; for (const [k, v] of Object.entries(s.dropped as Record<string, number>)) dropped[k] = (dropped[k] ?? 0) + v; }
        await load();
        if (!d.remaining) break;
      }
      const why = Object.entries(dropped).map(([k, v]) => `${v} ${k}`).join("; ");
      setToast({ msg: `${saved} new event${saved === 1 ? "" : "s"}, ${updated} merged into existing.${tidyRemoved || tidyMerged ? ` Tidied up: ${tidyRemoved} weak ones removed, ${tidyMerged} duplicates skipped.` : ""}${why ? ` Not kept: ${why}.` : ""}` });
    } finally { setSyncing(null); await load(); }
  }

  async function copyLink() {
    if (!data?.icsUrl) { setToast({ msg: "The calendar link is not set up yet. Ask whoever manages this workspace to finish the setup.", err: true }); return; }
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
  const sel = "w-full rounded-xl border bg-transparent px-3 py-2 text-sm text-ink outline-none";

  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <div className="page space-y-8">
        {!demo && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button onClick={copyLink} className="btn-secondary px-4 py-2 text-sm" title="Adds your shortlisted and attending events to Google Calendar or Outlook">Add to my calendar</button>
            <button onClick={syncNow} disabled={!!syncing} className="btn-accent px-5 py-2 text-sm">{syncing ?? "Find new events"}</button>
          </div>
        )}

        {/* 1. Top 3 */}
        <section aria-labelledby="top3">
          <h2 id="top3" className="text-xl">Top 3 recommended events</h2>
          <p className="mt-1 text-sm text-slate-600">In-person US events that fit your customers best. The soonest one comes first when it is a tie.</p>
          {loading ? <p className="mt-4 text-sm text-meta">Loading events…</p> : top.length === 0 ? (
            <div className="card mt-4 border-dashed p-8 text-center text-sm text-slate-600">
              {demo ? "No verified in-person events are in the demo record yet." : <>No strong in-person US events yet. Press <span className="font-medium text-ink">Find new events</span> to search your industries.</>}
            </div>
          ) : (
            <div className="mt-4 grid gap-5 md:grid-cols-3">
              {top.map(({ event: e, priority }) => (
                <article key={e.id} className="card flex flex-col overflow-hidden shadow-lift">
                  <div className={`px-5 py-2 text-xs font-semibold uppercase tracking-wide ${P_RIBBON[priority]}`}>{PRIORITY_LABEL[priority]}</div>
                  <div className="flex flex-1 flex-col gap-4 p-5">
                    <div className="flex items-start gap-4">
                      <DateBlock start={e.startDate} />
                      <div className="min-w-0">
                        <a href={safeUrl(e.sourceUrl) || regUrl(e) || undefined} target="_blank" rel="noreferrer" className="break-words text-base font-semibold leading-snug text-ink hover:underline">{e.title}</a>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <span className="pill pill-step">{where(e)}</span>
                        </div>
                      </div>
                    </div>
                    <div className="text-sm text-slate-600">
                      <div>{fmtDate(e)}</div>
                      {e.organizer && <div>Hosted by <span className="font-medium text-ink">{e.organizer}</span></div>}
                    </div>
                    <p className="rounded-xl bg-slate-50 p-3 text-sm text-body"><span className="font-medium text-ink">Why it fits: </span>{friendlyWhy(e, ctx)}</p>
                    <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-1">
                      <button onClick={() => invite(e)} className="btn-accent px-4 py-2.5 text-sm">Invite Shortlisted Firms</button>
                      {regUrl(e) ? <a href={regUrl(e)} target="_blank" rel="noreferrer" className="text-sm font-medium text-accent-text hover:underline">Register</a> : <span className="text-sm text-meta">No link yet</span>}
                    </div>
                    {e.evidence && <div className="-mt-1"><EvidenceTip ev={e.evidence} label="See the source" /></div>}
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
              <h2 id="all-events" className="text-xl">All upcoming events</h2>
              <p className="mt-1 text-sm text-slate-600">Top priority events are worth planning for now, regional matches are worth considering, and the rest are worth a look.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div role="group" aria-label="Filter by priority" className="flex flex-wrap gap-1 rounded-full bg-slate-100 p-1 text-sm">
                {(["all", "P1", "P2", "P3"] as const).map((k) => (
                  <button key={k} onClick={() => setPrio(k)} aria-pressed={prio === k} className={`rounded-full px-3.5 py-1.5 transition ${prio === k ? "bg-accent font-medium text-white shadow-card" : "text-slate-600 hover:text-ink"}`}>
                    {k === "all" ? `All (${withP.length})` : `${PRIORITY_SHORT[k]} (${pCount[k]})`}
                  </button>
                ))}
              </div>
              <button onClick={() => setHideVirtual(!hideVirtual)} aria-pressed={hideVirtual} title="Online-only events are listed after in-person ones. Turn this on to hide them." className={`px-3 py-2 text-sm ${hideVirtual ? "btn-tint" : "btn-secondary"}`}>{hideVirtual ? "Online events hidden" : "Hide online events"}</button>
              <button onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters} className="btn-secondary px-3 py-2 text-sm">{showFilters ? "Fewer filters" : "More filters"}</button>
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
                  <p>We only keep events that have a real, working event page.</p>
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
              {shown.map(({ e, p }) => <EventRow key={e.id} e={e} p={p} industries={industries} onStatus={setEventStatus} onInvite={invite} />)}
            </ul>
          )}
        </section>

        {/* 3. Legal journals & lawyer webinars */}
        <section aria-labelledby="legal-media">
          <h2 id="legal-media" className="text-xl">Legal journals &amp; lawyer webinars</h2>
          <p className="mt-1 text-sm text-slate-600">Where law-firm marketing and operations leaders read and learn. Useful for sponsorships, guest articles and who to follow.</p>

          <h3 className="mt-5 text-sm font-medium text-ink">Upcoming online sessions for lawyers</h3>
          {legalWebinars.length === 0 ? (
            <p className="card mt-2 border-dashed p-5 text-sm text-slate-600">{demo ? "No verified online sessions are in the demo record yet." : "No upcoming online sessions for legal audiences have been found yet."}</p>
          ) : (
            <ul className="card mt-2 divide-y">
              {legalWebinars.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                  <DateBlock start={e.startDate} size="sm" />
                  <div className="min-w-0 flex-1 text-sm">
                    <a href={safeUrl(e.sourceUrl) || regUrl(e) || undefined} target="_blank" rel="noreferrer" className="font-medium text-ink hover:underline">{e.title}</a>
                    <span className="text-slate-600"> · {e.organizer}</span>
                    <div className="text-xs text-slate-500">{fmtDate(e)}</div>
                  </div>
                  {e.evidence && <EvidenceTip ev={e.evidence} label="See the source" />}
                  {regUrl(e) && <a href={regUrl(e)} target="_blank" rel="noreferrer" className="text-sm font-medium text-accent-text hover:underline">Register</a>}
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
                  {j.evidence && <EvidenceTip ev={j.evidence} label="Why it is listed" align="right" />}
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
