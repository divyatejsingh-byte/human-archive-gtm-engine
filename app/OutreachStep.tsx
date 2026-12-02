"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Company } from "@/lib/ui-types";
import { analyzeEmail, PART_META, type RubricPart } from "@/lib/email-rubric";
import { buildSources, companyFacts, partTexts } from "@/lib/outreach-sources";
import { demoRewrite } from "@/lib/demo-rewrite";
import { FIT_CLASS, fitLabel, STATUS_CLASS, statusTag } from "@/lib/friendly";
import { verifLabel } from "./Badges";
import { CompanyAvatar } from "./Visuals";
import { safeUrl } from "@/lib/safe-url";

type Post = (label: string, url: string, payload: unknown) => Promise<{ ok: boolean; data: any }>;
type DemoDraft = { subject: string; body: string; approved: boolean };
const primary = (c: Company) => c.contacts.find((k) => k.isPrimary) ?? c.contacts[0];
const isQuarantined = (s?: string | null) => !s || s === "invalid" || s === "unknown";
/** One soft colour per email part, used for the numbered badges and the highlights. */
const PART_DOT: Record<number, string> = { 1: "bg-orange-600", 2: "bg-indigo-600", 3: "bg-emerald-600", 4: "bg-sky-600" };
const PART_BG: Record<number, string> = { 1: "bg-orange-100", 2: "bg-indigo-100", 3: "bg-emerald-100", 4: "bg-sky-100" };
const PART_TEXT: Record<number, string> = { 1: "text-orange-700", 2: "text-indigo-700", 3: "text-emerald-700", 4: "text-sky-700" };

function Mark({ status }: { status: RubricPart["status"] }) {
  const cls = status === "ok" ? "border-emerald-500 bg-emerald-50 text-emerald-600" : status === "weak" ? "border-amber-500 bg-amber-50 text-amber-600" : "border-slate-300 text-slate-400";
  return (
    <span aria-label={status} className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${cls}`}>
      {status === "ok" ? <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m2.5 6.4 2.3 2.3 4.7-5" /></svg>
        : status === "weak" ? <span className="text-[11px] font-semibold leading-none">!</span> : <span className="text-[13px] leading-none">–</span>}
    </span>
  );
}

export default function OutreachStep({ companies, selectedId, onSelect, demo, post, call, reload, setToast, competitorNames, onGoPipeline }: {
  companies: Company[]; selectedId: string | null; onSelect: (id: string | null) => void; demo: boolean;
  post: Post; call: (label: string, url: string, init?: RequestInit) => Promise<{ ok: boolean; data: any }>;
  reload: () => Promise<void>; setToast: (t: { msg: string; err?: boolean }) => void; competitorNames: string[]; onGoPipeline: () => void;
}) {
  const withDrafts = useMemo(() => companies.filter((c) => c.draft && !c.rejected).sort((a, b) => (b.icpScore ?? -1) - (a.icpScore ?? -1)), [companies]);
  const selected = companies.find((c) => c.id === selectedId) ?? null;
  const [demoDrafts, setDemoDrafts] = useState<Record<string, DemoDraft>>({});
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [feedback, setFeedback] = useState("");
  const [view, setView] = useState<"edit" | "structure">("edit");
  const [hot, setHot] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const approving = useRef(false); // a fast double click must not save and approve twice

  const d = selected?.draft ?? null;
  const dd = selected ? demoDrafts[selected.id] : undefined;
  const savedSubject = dd?.subject ?? d?.subject ?? "", savedBody = dd?.body ?? d?.body ?? "";
  const approved = demo ? !!dd?.approved : !!d?.humanVerified;
  const sent = !!d?.sentAt;
  useEffect(() => { setSubject(savedSubject); setBody(savedBody); setFeedback(""); setView("edit"); setHot(null); setShowAll(false); }, [selectedId, savedSubject, savedBody]);

  const poc = selected ? primary(selected) : undefined;
  const dirty = !!d && (subject !== savedSubject || body !== savedBody);
  const blocked = !demo && !!poc && isQuarantined(poc.verificationStatus);

  const rubric = useMemo(() => (selected ? analyzeEmail(body, { company: selected.name, facts: companyFacts(selected), competitors: competitorNames }) : null), [selected, body, competitorNames]);
  const sources = useMemo(() => (selected && rubric ? buildSources(selected, partTexts(rubric.parts)) : []), [selected, rubric]);

  /* ---------- actions ---------- */
  async function saveEdits(): Promise<boolean> {
    if (!selected) return false;
    if (demo) { setDemoDrafts((m) => ({ ...m, [selected.id]: { subject, body, approved: false } })); return true; }
    const r = await call("save", "/api/draft-email", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ companyId: selected.id, subject, body }) });
    if (r.ok) { setToast({ msg: r.data.reapprovalRequired ? "Saved. Approval cleared: approve the edited text again." : "Draft saved." }); await reload(); }
    return r.ok;
  }
  async function rewrite() {
    if (!selected) return;
    setBusy("rewrite");
    try {
      if (demo) {
        // Demo Mode is offline: local rules over the verified facts, no server call.
        const r = demoRewrite(selected, { subject, body }, feedback);
        setSubject(r.subject); setBody(r.body); setDemoDrafts((m) => ({ ...m, [selected.id]: { subject: r.subject, body: r.body, approved: false } })); setFeedback("");
        setToast({ msg: r.note });
      } else {
        const r = await post("regen", "/api/draft-email", { companyId: selected.id, feedback: feedback || undefined });
        if (r.ok) { setFeedback(""); setToast({ msg: `New draft (${r.data.mode}, ${r.data.words} words). Approval cleared.` }); await reload(); }
      }
    } finally { setBusy(null); }
  }
  async function approve() {
    if (!selected) return;
    if (demo) { setDemoDrafts((m) => ({ ...m, [selected.id]: { subject, body, approved: true } })); setToast({ msg: "Approved and locked (demo: nothing is ever sent)." }); return; }
    setBusy("approve");
    const r = await post("queue", "/api/review", { companyId: selected.id, action: "queue", subject, body });
    setBusy(null);
    if (r.ok) { setToast({ msg: "Approved and queued. It will not be sent until you press Send." }); await reload(); }
  }
  function unlock() { if (selected && demo) setDemoDrafts((m) => ({ ...m, [selected.id]: { subject, body, approved: false } })); else void saveEdits(); }
  async function sendNow() {
    if (!selected || demo) return;
    if (!window.confirm(`Send this email to ${poc?.name ?? "the contact"} <${poc?.email}> now?`)) return;
    setBusy("send");
    const r = await post("send", "/api/send", { companyId: selected.id });
    setBusy(null);
    if (r.ok) { setToast({ msg: r.data.mode === "dry_run" ? `Practice send recorded for ${r.data.to}. Nothing was emailed (no Resend key).` : `Sent to ${r.data.to}.` }); await reload(); }
  }
  async function notAFit() {
    if (!selected || demo) { if (selected) setToast({ msg: "Demo records stay in place. Use Live Mode to reject real companies." }); return; }
    if (busy) return;
    if (!window.confirm(`Mark ${selected.name} as not a good fit? Its draft will be unapproved and it leaves this list.`)) return;
    setBusy("reject");
    try {
      const r = await post("reject", "/api/review", { companyId: selected.id, action: "reject" });
      if (r.ok) { await reload(); onSelect(null); }
    } finally { setBusy(null); }
  }

  /* ---------- no company picked ---------- */
  if (!selected || !d) {
    return (
      <div className="page">
        {!withDrafts.length ? (
          <div className="card p-10 text-center">
            <p className="text-[15px] text-slate-600">No emails to review yet. {demo ? "" : "Score a company in the pipeline and its first draft appears here."}</p>
            <button onClick={onGoPipeline} className="btn-accent mt-5 px-5 py-2.5 text-sm">Go to Target Pipeline</button>
          </div>
        ) : (
          <>
            <p className="mb-4 text-[14px] text-slate-600">Pick a company to open its email.</p>
            <ul className="grid gap-3 sm:grid-cols-2">
              {withDrafts.map((c) => {
                const tag = statusTag(c); const f = fitLabel(c.icpScore);
                return (
                  <li key={c.id}>
                    <button onClick={() => onSelect(c.id)} className="card flex w-full items-center gap-3 p-4 text-left transition hover:-translate-y-0.5 hover:shadow-lift">
                      <CompanyAvatar name={c.name} size={40} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-ink">{c.name}</span>
                        <span className="block truncate text-xs text-slate-500">{c.draft!.subject}</span>
                        <span className="mt-1.5 flex flex-wrap gap-1.5">
                          <span className={`pill ${FIT_CLASS[f.tone].badge}`}>{c.icpScore == null ? f.label : `${f.label} · ${c.icpScore}`}</span>
                          {tag && <span className={`pill ${STATUS_CLASS[tag]}`}>{tag}</span>}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    );
  }

  const partFor = (id: number) => rubric!.parts.find((p) => p.id === id)!;
  const shown = showAll ? sources : sources.slice(0, 4);
  const tag = statusTag({ ...selected, draft: demo ? { ...selected.draft!, humanVerified: approved } : selected.draft });
  const f = fitLabel(selected.icpScore);

  return (
    <div className="page">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <CompanyAvatar name={selected.name} size={44} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-[19px]">{selected.name}</h2>
              <span className={`pill ${FIT_CLASS[f.tone].badge}`}>{selected.icpScore == null ? f.label : `${f.label} · ${selected.icpScore}`}</span>
              {tag && <span className={`pill ${STATUS_CLASS[tag]}`}>{tag}</span>}
            </div>
            <a href={`https://${selected.domain}`} target="_blank" rel="noreferrer" className="text-xs text-slate-500 hover:underline">{selected.demo?.hq || selected.domain}</a>
          </div>
        </div>
        <label className="flex items-center gap-2 text-[13px] text-slate-600">
          Switch company
          <select value={selected.id} onChange={(e) => onSelect(e.target.value)} className="rounded-xl border bg-surface px-3 py-2 text-sm text-ink shadow-card">
            {withDrafts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      </div>

      <div className="mt-6 grid gap-8 lg:grid-cols-[3fr_2fr]">
        {/* ---------------- LEFT: the email (60%) ---------------- */}
        <section className="min-w-0 space-y-4">
          <div className="overflow-hidden rounded-2xl border border-orange-200/70 bg-surface shadow-lift">
            <div className="flex items-center gap-2 border-b border-orange-100 bg-tint px-5 py-2.5 text-[12.5px] font-medium text-accent-text">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="2" y="3.5" width="12" height="9" rx="1.5" /><path d="m2.5 4.5 5.5 4 5.5-4" /></svg>
              Your email
              <span className="ml-auto font-normal text-slate-500">{rubric?.words ?? 0} words{rubric && rubric.words >= 120 ? " (a bit long)" : ""}</span>
            </div>
            <div className="divide-y">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-[13.5px]">
                <span className="w-16 text-slate-500">To</span>
                {poc ? (
                  <span className="min-w-0 text-ink">
                    <span className="font-medium">{poc.name}</span>{poc.role ? <span className="text-slate-500">, {poc.role}</span> : null}
                    {poc.email ? <span className="text-slate-500"> &lt;{poc.email}&gt;</span> : <span className="text-slate-500"> (email not found yet)</span>}
                    {poc.email && <span className={`ml-2 pill ${poc.verificationStatus === "valid" ? "pill-ok" : poc.verificationStatus === "accept_all" ? "pill-warn" : "pill-neutral"}`}>{verifLabel(poc.verificationStatus)}</span>}
                  </span>
                ) : <span className="text-slate-500">No contact yet. Find one from the pipeline first.</span>}
              </div>
              <div className="flex items-center gap-3 px-5 py-1.5">
                <span className="w-16 text-[13.5px] text-slate-500">Subject</span>
                <input value={subject} onChange={(e) => setSubject(e.target.value)} disabled={sent || approved} className="w-full border-0 bg-transparent px-0 py-2 text-[15px] font-semibold text-ink focus:shadow-none disabled:opacity-70" placeholder="Subject" />
              </div>
              <div className="px-5 pb-4 pt-3">
                <div className="mb-2.5 inline-flex rounded-full bg-slate-100 p-1 text-[12.5px]" role="tablist">
                  {(["edit", "structure"] as const).map((v) => (
                    <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)} className={`rounded-full px-3 py-1 ${view === v ? "bg-surface font-semibold text-ink shadow-card" : "text-slate-600"}`}>{v === "edit" ? "Edit" : "Show the 4 parts"}</button>
                  ))}
                </div>
                {view === "edit" ? (
                  <textarea value={body} onChange={(e) => setBody(e.target.value)} disabled={sent || approved} rows={14} className="w-full rounded-xl border bg-canvas px-4 py-3 text-[15px] leading-relaxed disabled:opacity-70" />
                ) : (
                  <div className="min-h-[18rem] whitespace-pre-wrap rounded-xl border bg-canvas px-4 py-3 text-[15px] leading-relaxed text-ink">
                    {rubric!.segments.map((s, i) => s.part ? (
                      <mark key={i} className={`rounded px-0.5 text-ink transition-colors ${PART_BG[s.part]} ${hot === s.part ? "ring-2 ring-current/30" : ""}`}>
                        <sup className={`mr-0.5 font-mono text-[9.5px] font-semibold ${PART_TEXT[s.part]}`}>{s.part}</sup>{s.text}
                      </mark>
                    ) : <span key={i}>{s.text}</span>)}
                  </div>
                )}
              </div>
            </div>
          </div>

          <form onSubmit={(e) => { e.preventDefault(); if (!busy && !sent && !approved) void rewrite(); }} className="flex gap-2">
            <input value={feedback} onChange={(e) => setFeedback(e.target.value)} disabled={sent || approved} placeholder='Ask for a change, e.g. "Make the opening tighter and focus on Clio-to-warehouse sync"' className="min-w-0 flex-1 rounded-xl border px-4 py-2.5 text-sm shadow-card" aria-label="Ask for a change" />
            <button type="submit" disabled={!!busy || sent || approved || (!demo ? false : !feedback.trim())} className="btn-tint shrink-0 px-5 py-2.5 text-sm">{busy === "rewrite" ? "Rewriting…" : "Rewrite"}</button>
          </form>

          {blocked && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[13px] text-rose-700">We could not confirm this email address ({verifLabel(poc?.verificationStatus)}), so sending stays off to protect your reputation. You can still approve the email.</p>}
          {demo && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[13px] text-amber-700">Demo sandbox: your edits and approvals stay in this browser tab. Nothing is saved or emailed.</p>}

          <div className="rounded-2xl border bg-surface p-5 shadow-card">
            <div className="eyebrow mb-3">Review &amp; Approve Before Sending</div>
            <div className="flex flex-wrap items-center gap-3">
              {sent ? <span className="pill pill-brand">Sent{d.sendMode === "dry_run" ? " (practice)" : ""}</span>
                : approved ? (
                  <>
                    <span className="pill pill-ok">Approved and locked</span>
                    {!demo && <button onClick={sendNow} disabled={!!busy || blocked || !poc?.email} className="btn-secondary px-4 py-2.5 text-sm">Send now</button>}
                    <button onClick={unlock} disabled={!!busy} className="text-sm text-slate-600 underline">Unlock to edit</button>
                  </>
                ) : (
                  <>
                    <button onClick={async () => { if (approving.current) return; approving.current = true; try { if (dirty && !demo && !(await saveEdits())) return; await approve(); } finally { approving.current = false; } }} disabled={!!busy || !subject.trim() || !body.trim()} className="btn-accent px-6 py-3 text-[15px]" title="Locks exactly this text. It does not send anything.">
                      {busy === "approve" ? "Approving…" : "Approve & Ready to Send"}
                    </button>
                    {dirty && <button onClick={saveEdits} disabled={!!busy} className="btn-secondary px-4 py-3 text-sm">Save my edits</button>}
                  </>
                )}
              <button onClick={notAFit} disabled={!!busy || sent} className="ml-auto text-sm text-slate-500 hover:text-rose-600">Not a good fit</button>
            </div>
            <p className="mt-3 text-[12.5px] text-slate-500">Approving locks this exact text. Nothing is sent until you press Send.</p>
          </div>
        </section>

        {/* ---------------- RIGHT: structure and sources (40%) ---------------- */}
        <aside className="min-w-0 space-y-8">
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[16px]">Your email in 4 parts</h2>
              <span className="text-xs text-slate-500">{rubric!.parts.filter((p) => p.status === "ok").length} of 4 in place</span>
            </div>
            <ol className="space-y-2.5">
              {PART_META.map((m) => {
                const p = partFor(m.id);
                return (
                  <li key={m.id} onMouseEnter={() => setHot(m.id)} onMouseLeave={() => setHot(null)} className="card p-4">
                    <div className="flex items-start gap-3">
                      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold text-white ${PART_DOT[m.id]}`}>{m.id}</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[14px] font-semibold text-ink">{m.label}</span>
                          <Mark status={p.status} />
                          <span title={m.rule} className="cursor-help text-[11px] text-slate-400" aria-label={`About: ${m.rule}`}>(i)</span>
                        </div>
                        {p.excerpt ? (
                          <button onClick={() => setView("structure")} className={`mt-2 block w-full rounded-lg px-3 py-2 text-left text-[12.5px] leading-snug text-slate-700 ${PART_BG[m.id]} hover:brightness-95`} title="Show this in your email">&ldquo;{p.excerpt.length > 170 ? `${p.excerpt.slice(0, 168)}…` : p.excerpt}&rdquo;</button>
                        ) : null}
                        <p className={`mt-1.5 text-[12.5px] ${p.status === "ok" ? "text-slate-500" : "text-amber-700"}`}>{p.note}</p>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
            {rubric!.issues.length > 0 && (
              <ul className="mt-3 space-y-1 text-[12.5px] text-amber-700">{rubric!.issues.map((x) => <li key={x}>{x}</li>)}</ul>
            )}
          </section>

          <section>
            <div className="mb-3">
              <h2 className="text-[16px]">Why This Company Fits &amp; Live News Hooks</h2>
              <p className="text-xs text-slate-500">Open each source to check a claim before you approve.</p>
            </div>
            {!sources.length ? (
              <p className="card p-4 text-[13px] text-slate-600">No sources are saved for this email, so please double-check every claim yourself.</p>
            ) : (
              <ul className="space-y-2.5">
                {shown.map((s) => (
                  <li key={s.id} className="card p-4">
                    <div className="flex items-center gap-2">
                      <span className="eyebrow">{s.label === "Verified demo dataset record" ? "Checked source" : s.label}</span>
                      {s.usedByDraft && <span className="text-[11px] text-slate-400">· used in this email</span>}
                      {s.backs.length > 0 && <span className="ml-auto flex gap-1">{s.backs.map((n) => <span key={n} className={`flex h-5 w-5 items-center justify-center rounded-full text-[10.5px] font-semibold text-white ${PART_DOT[n]}`} title={`Backs part ${n}`}>{n}</span>)}</span>}
                    </div>
                    {s.url ? (
                      <a href={safeUrl(s.url) || undefined} target="_blank" rel="noreferrer" className="group mt-1.5 flex items-start gap-1.5 break-words text-[14px] font-medium text-cobalt hover:underline">
                        {s.title}
                        <svg className="mt-1 shrink-0 opacity-70 group-hover:opacity-100" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-label="Opens in a new tab"><path d="M4.5 2.5h-2v7h7v-2M7 2.5h2.5V5M9.5 2.5 5.5 6.5" /></svg>
                      </a>
                    ) : <div className="mt-1.5 text-[14px] font-medium text-ink">{s.title}</div>}
                    {s.quote && <blockquote className="mt-1.5 rounded-lg bg-slate-50 px-3 py-2 text-[12.5px] italic leading-snug text-slate-600">&ldquo;{s.quote}&rdquo;</blockquote>}
                  </li>
                ))}
              </ul>
            )}
            {sources.length > 4 && <button onClick={() => setShowAll((v) => !v)} className="mt-3 text-[13px] text-slate-600 underline">{showAll ? "Show fewer" : `Show ${sources.length - 4} more`}</button>}
          </section>
        </aside>
      </div>
    </div>
  );
}
