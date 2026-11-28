"use client";
import { useEffect, useMemo, useState } from "react";
import type { Company } from "@/lib/ui-types";
import { analyzeEmail, PART_META, type RubricPart } from "@/lib/email-rubric";
import { buildSources, companyFacts, partTexts } from "@/lib/outreach-sources";
import { verifLabel } from "./Badges";
import { CompanyAvatar } from "./Visuals";

type Post = (label: string, url: string, payload: unknown) => Promise<{ ok: boolean; data: any }>;
type DemoDraft = { subject: string; body: string; approved: boolean };
const primary = (c: Company) => c.contacts.find((k) => k.isPrimary) ?? c.contacts[0];
const isQuarantined = (s?: string | null) => !s || s === "invalid" || s === "unknown";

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
        const r = await post("rewrite", "/api/outreach/rewrite", { companyName: selected.name, facts: companyFacts(selected), subject, body, feedback });
        if (r.ok) { setSubject(r.data.subject); setBody(r.data.body); setDemoDrafts((m) => ({ ...m, [selected.id]: { subject: r.data.subject, body: r.data.body, approved: false } })); setFeedback(""); setToast({ msg: "Rewritten from the verified facts only. Approval cleared." }); }
        else setToast({ msg: r.data.error || "Rewrite is not available right now.", err: true });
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
    const r = await post("reject", "/api/review", { companyId: selected.id, action: "reject" });
    if (r.ok) { await reload(); onSelect(null); }
  }

  /* ---------- no company picked ---------- */
  if (!selected || !d) {
    return (
      <div className="page">
        <h1 className="page-title">Direct Outreach</h1>
        <p className="page-lead">Write, check and approve one email at a time. Pick a company to open its draft.</p>
        <div className="section">
          {!withDrafts.length ? (
            <div className="card p-8 text-center">
              <p className="text-slate-600">No drafts yet. {demo ? "" : "Score a company in the pipeline and its first draft appears here."}</p>
              <button onClick={onGoPipeline} className="btn-secondary mt-4 px-4 py-2 text-sm">Go to Target Pipeline</button>
            </div>
          ) : (
            <ul className="card divide-y">
              {withDrafts.map((c) => (
                <li key={c.id}>
                  <button onClick={() => onSelect(c.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50">
                    <CompanyAvatar name={c.name} domain={c.domain} size={28} />
                    <span className="min-w-0 flex-1"><span className="block truncate font-medium text-ink">{c.name}</span><span className="block truncate text-xs text-slate-500">{c.draft!.subject}</span></span>
                    <span className="text-xs text-slate-500">Fit {c.icpScore ?? "–"}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  }

  const partFor = (id: number) => rubric!.parts.find((p) => p.id === id)!;
  const shown = showAll ? sources : sources.slice(0, 4);

  return (
    <div className="page">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Direct Outreach</h1>
          <p className="page-lead">Read, edit and approve. Nothing is ever sent without your approval.</p>
        </div>
        <label className="flex items-center gap-2 text-[13px] text-slate-600">
          Company
          <select value={selected.id} onChange={(e) => onSelect(e.target.value)} className="rounded-lg border px-3 py-1.5 text-sm text-ink">
            {withDrafts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[3fr_2fr]">
        {/* ---------------- LEFT: composer (60%) ---------------- */}
        <section className="min-w-0 space-y-4">
          <div className="flex items-center gap-3">
            <CompanyAvatar name={selected.name} domain={selected.domain} size={30} />
            <div className="min-w-0">
              <div className="truncate font-semibold text-ink">{selected.name}</div>
              <a href={`https://${selected.domain}`} target="_blank" rel="noreferrer" className="text-xs text-slate-500 hover:underline">{selected.domain}</a>
            </div>
            {selected.icpScore != null && <span className="ml-auto text-xs text-slate-500" title="Score against your ICP">ICP fit {selected.icpScore}</span>}
          </div>

          <div className="card divide-y">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-[13px]">
              <span className="w-14 text-slate-500">To</span>
              {poc ? (
                <span className="min-w-0 text-ink">
                  <span className="font-medium">{poc.name}</span>{poc.role ? <span className="text-slate-500">, {poc.role}</span> : null}
                  {poc.email ? <span className="text-slate-500"> &lt;{poc.email}&gt;</span> : <span className="text-slate-500"> (email not looked up)</span>}
                  {poc.email && <span className={`ml-2 pill ${poc.verificationStatus === "valid" ? "pill-ok" : poc.verificationStatus === "accept_all" ? "pill-warn" : "pill-neutral"}`}>{verifLabel(poc.verificationStatus)}</span>}
                </span>
              ) : <span className="text-slate-500">No contact yet. Get an email and phone in the pipeline first.</span>}
            </div>
            <div className="flex items-center gap-3 px-4 py-1.5">
              <span className="w-14 text-[13px] text-slate-500">Subject</span>
              <input value={subject} onChange={(e) => setSubject(e.target.value)} disabled={sent || approved} className="w-full border-0 bg-transparent px-0 py-1.5 text-[14.5px] font-medium text-ink focus:shadow-none disabled:opacity-70" placeholder="Subject" />
            </div>
            <div className="px-4 pb-3 pt-2.5">
              <div className="mb-2 flex items-center justify-between">
                <div className="inline-flex rounded-lg border p-0.5 text-[12.5px]" role="tablist">
                  {(["edit", "structure"] as const).map((v) => (
                    <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)} className={`rounded-md px-2.5 py-1 ${view === v ? "bg-slate-100 font-medium text-ink" : "text-slate-600"}`}>{v === "edit" ? "Edit" : "Structure view"}</button>
                  ))}
                </div>
                <span className={`text-xs ${rubric && rubric.words >= 120 ? "text-rose-600" : "text-slate-500"}`}>{rubric?.words ?? 0} words</span>
              </div>
              {view === "edit" ? (
                <textarea value={body} onChange={(e) => setBody(e.target.value)} disabled={sent || approved} rows={14} className="w-full rounded-lg border px-3 py-2.5 text-[14.5px] leading-relaxed disabled:opacity-70" />
              ) : (
                <div className="min-h-[18rem] whitespace-pre-wrap rounded-lg border bg-slate-50 px-3 py-2.5 text-[14.5px] leading-relaxed text-ink">
                  {rubric!.segments.map((s, i) => s.part ? (
                    <mark key={i} className={`rounded px-0.5 text-ink transition-colors ${hot === s.part ? "bg-indigo-200" : "bg-indigo-100"}`}>
                      <sup className="mr-0.5 font-mono text-[9.5px] text-indigo-700">{String(s.part).padStart(2, "0")}</sup>{s.text}
                    </mark>
                  ) : <span key={i}>{s.text}</span>)}
                </div>
              )}
            </div>
          </div>

          <form onSubmit={(e) => { e.preventDefault(); if (!busy && !sent && !approved) void rewrite(); }} className="flex gap-2">
            <input value={feedback} onChange={(e) => setFeedback(e.target.value)} disabled={sent || approved} placeholder='Rewrite with feedback, e.g. "Make the opening tighter and focus on Clio-to-warehouse sync"' className="min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm" aria-label="Rewrite with feedback" />
            <button type="submit" disabled={!!busy || sent || approved || (!demo ? false : !feedback.trim())} className="btn-secondary shrink-0 px-4 py-2 text-sm">{busy === "rewrite" ? "Rewriting…" : "Rewrite"}</button>
          </form>

          {blocked && <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-[13px] text-rose-700">We could not verify this email address ({verifLabel(poc?.verificationStatus)}), so sending stays off to protect your sender reputation. You can still approve and queue it.</p>}
          {demo && <p className="rounded-lg border bg-slate-50 p-3 text-[13px] text-slate-600">Demo Mode: you can edit, rewrite and approve here, but nothing is saved to the database and nothing is ever emailed.</p>}

          <div className="flex flex-wrap items-center gap-2 border-t pt-4">
            {sent ? <span className="pill pill-brand">Sent{d.sendMode === "dry_run" ? " (practice)" : ""}</span>
              : approved ? (
                <>
                  <span className="pill pill-ok">Approved and locked</span>
                  {!demo && <button onClick={sendNow} disabled={!!busy || blocked || !poc?.email} className="btn-secondary px-4 py-2 text-sm">Send approved email</button>}
                  <button onClick={unlock} disabled={!!busy} className="text-sm text-slate-600 underline">Unlock to edit</button>
                </>
              ) : (
                <>
                  <button onClick={async () => { if (dirty && !demo && !(await saveEdits())) return; await approve(); }} disabled={!!busy || !subject.trim() || !body.trim()} className="btn-primary px-5 py-2.5 text-sm" title="Locks exactly this text. It does not send anything.">
                    {busy === "approve" ? "Approving…" : "Approve & Queue Send"}
                  </button>
                  {dirty && <button onClick={saveEdits} disabled={!!busy} className="btn-secondary px-4 py-2.5 text-sm">Save edits</button>}
                </>
              )}
            <button onClick={notAFit} disabled={!!busy || sent} className="ml-auto text-sm text-slate-500 hover:text-rose-600">Not a fit</button>
          </div>
        </section>

        {/* ---------------- RIGHT: structure + sources (40%) ---------------- */}
        <aside className="min-w-0 space-y-8">
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[15px]">Email structure</h2>
              <span className="text-xs text-slate-500">{rubric!.parts.filter((p) => p.status === "ok").length} of 4 in place</span>
            </div>
            <ol className="card divide-y">
              {PART_META.map((m) => {
                const p = partFor(m.id);
                return (
                  <li key={m.id} onMouseEnter={() => setHot(m.id)} onMouseLeave={() => setHot(null)} className="px-4 py-3">
                    <div className="flex items-start gap-3">
                      <Mark status={p.status} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2">
                          <span className="font-mono text-[11px] text-slate-500">{String(m.id).padStart(2, "0")}</span>
                          <span className="text-[13.5px] font-medium text-ink">{m.label}</span>
                          <span title={m.rule} className="cursor-help text-[11px] text-slate-400" aria-label={`About: ${m.rule}`}>(i)</span>
                        </div>
                        {p.excerpt ? (
                          <button onClick={() => setView("structure")} className="mt-1.5 block w-full rounded-md bg-indigo-50 px-2 py-1.5 text-left text-[12.5px] leading-snug text-slate-700 hover:bg-indigo-100" title="Show this in the email">&ldquo;{p.excerpt.length > 170 ? `${p.excerpt.slice(0, 168)}…` : p.excerpt}&rdquo;</button>
                        ) : null}
                        <p className={`mt-1 text-[12px] ${p.status === "ok" ? "text-slate-500" : "text-amber-700"}`}>{p.note}</p>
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
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[15px]">Grounded sources</h2>
              <span className="text-xs text-slate-500">Check each claim before approving</span>
            </div>
            {!sources.length ? (
              <p className="card p-4 text-[13px] text-slate-600">No sources are stored for this draft, so every claim in it needs a manual check.</p>
            ) : (
              <ul className="card divide-y">
                {shown.map((s) => (
                  <li key={s.id} className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="eyebrow">{s.label}</span>
                      {s.usedByDraft && <span className="text-[11px] text-slate-400">· used in draft</span>}
                      {s.backs.length > 0 && <span className="ml-auto font-mono text-[10.5px] text-indigo-700">backs {s.backs.map((n) => String(n).padStart(2, "0")).join(" ")}</span>}
                    </div>
                    {s.url ? <a href={s.url} target="_blank" rel="noreferrer" className="mt-1 block break-words text-[13.5px] font-medium text-cobalt hover:underline">{s.title}</a> : <div className="mt-1 text-[13.5px] font-medium text-ink">{s.title}</div>}
                    {s.quote && <blockquote className="mt-1.5 text-[12.5px] italic leading-snug text-slate-600">&ldquo;{s.quote}&rdquo;</blockquote>}
                    {s.url && <div className="mt-1 break-all text-[11px] text-slate-400">{s.url}</div>}
                  </li>
                ))}
              </ul>
            )}
            {sources.length > 4 && <button onClick={() => setShowAll((v) => !v)} className="mt-2 text-[13px] text-slate-600 underline">{showAll ? "Show fewer" : `Show ${sources.length - 4} more`}</button>}
          </section>
        </aside>
      </div>
    </div>
  );
}
