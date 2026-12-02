"use client";
import { useMemo, useState } from "react";
import { analyzeEmail } from "@/lib/email-rubric";
import { FIT_CLASS, fitLabel } from "@/lib/friendly";
import { CompanyAvatar } from "./Visuals";
import { buildDemoPartners, type DemoPartner } from "@/lib/demo-partners";

/** Demo Step 06: real US agencies that serve law firms, scored and with a co-sell draft. Static, offline; approvals live in this tab only. */
export default function DemoPartnersStep({ focusName, onToast }: { focusName?: string | null; onToast: (t: { msg: string; err?: boolean }) => void }) {
  const partners = useMemo(() => buildDemoPartners(), []);
  const [sel, setSel] = useState<DemoPartner | null>(null);
  const [body, setBody] = useState("");
  const [subject, setSubject] = useState("");
  const [approved, setApproved] = useState<Record<string, boolean>>({});
  const open = (p: DemoPartner) => { setSel(p); setSubject(p.draft.subject); setBody(p.draft.body); };
  const rub = sel ? analyzeEmail(body, { company: sel.name, facts: sel.sources.map((s) => s.quote) }) : null;

  return (
    <div className="page">
      {focusName && <p className="mb-4 text-[13.5px] text-slate-600">Introducing <b className="font-medium text-ink">{focusName}</b> to a partner: open one below.</p>}

      {!partners.length ? (
        <div className="card p-8 text-center text-slate-600">No verified partner records are loaded.</div>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[1fr_1fr]">
          <div className="card min-w-0 overflow-hidden">
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b"><th className="px-4 py-2.5 font-medium">Partner</th><th className="font-medium">Type</th><th className="pr-4 text-right font-medium">Fit</th></tr></thead>
              <tbody>
                {partners.map((p) => (
                  <tr key={p.id} onClick={() => open(p)} className={`cursor-pointer border-b last:border-0 hover:bg-slate-50 ${sel?.id === p.id ? "bg-slate-100" : ""}`}>
                    <td className="px-4 py-3"><div className="flex items-center gap-3"><CompanyAvatar name={p.name} size={36} /><div><div className="font-semibold text-ink">{p.name}</div><div className="text-xs text-slate-500">{p.location || p.domain}</div></div></div></td>
                    <td className="pr-2 text-xs text-slate-600">{p.typeLabel}</td>
                    <td className="pr-4 text-right"><span className={`pill whitespace-nowrap ${FIT_CLASS[fitLabel(p.score).tone].badge}`}>{fitLabel(p.score).label} · {p.score}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="min-w-0">
            {!sel || !rub ? <div className="card p-8 text-center text-sm text-slate-600">Pick a partner to see why it fits and to read its co-sell email.</div> : (
              <div className="space-y-6">
                <div><h2 className="text-[17px]">{sel.name}</h2><a href={`https://${sel.domain}`} target="_blank" rel="noreferrer" className="text-xs text-slate-500 hover:underline">{sel.domain}</a></div>
                <section>
                  <h3 className="mb-2 text-[14px]">Why they fit ({sel.score} of 100)</h3>
                  <ul className="space-y-1.5 text-[12.5px]">{sel.criteria.map((c) => <li key={c.id} className="flex gap-2"><span className="w-12 shrink-0 font-mono tabular-nums text-slate-500">{c.points}/{c.max}</span><span className="text-slate-700"><span className="font-medium text-ink">{c.name}.</span> {c.reason}</span></li>)}</ul>
                </section>
                {sel.leadership.length > 1 && (
                  <section>
                    <h3 className="mb-2 text-[14px]">Who leads this firm</h3>
                    <ul className="card divide-y text-[13px]">
                      {sel.leadership.map((l) => {
                        const best = sel.leader?.name === l.name;
                        return <li key={l.name} className="flex items-center justify-between gap-3 px-4 py-2.5"><span><b className="font-medium text-ink">{l.name}</b><span className="text-slate-500">, {l.title}</span></span>{best && <span className="pill pill-step">Best person to write to</span>}</li>;
                      })}
                    </ul>
                    <p className="mt-1.5 text-[12px] text-slate-500">No partnerships lead is listed on its team page, so the email goes to the closest role.</p>
                  </section>
                )}
                <section className="card divide-y">
                  <div className="px-4 py-2.5 text-[13px]"><span className="mr-3 text-slate-500">To</span>{sel.leader ? <span className="text-ink"><b className="font-medium">{sel.leader.name}</b>, {sel.leader.title} <span className="text-slate-500">(email not looked up)</span></span> : <span className="text-slate-500">No named contact on the pages checked</span>}</div>
                  <input value={subject} onChange={(e) => setSubject(e.target.value)} disabled={!!approved[sel.id]} className="w-full border-0 bg-transparent px-4 py-2.5 text-[14px] font-medium text-ink focus:shadow-none" aria-label="Subject" />
                  <textarea value={body} onChange={(e) => setBody(e.target.value)} disabled={!!approved[sel.id]} rows={11} className="w-full rounded-none border-0 px-4 py-3 text-[14px] leading-relaxed focus:shadow-none" aria-label="Email body" />
                </section>
                <div className="flex flex-wrap items-center gap-3">
                  {approved[sel.id] ? <><span className="pill pill-ok">Approved and locked</span><button onClick={() => setApproved((m) => ({ ...m, [sel.id]: false }))} className="text-sm text-slate-600 underline">Unlock to edit</button></>
                    : <button onClick={() => { setApproved((m) => ({ ...m, [sel.id]: true })); onToast({ msg: "Approved and locked (demo: nothing is ever sent)." }); }} className="btn-accent px-5 py-2.5 text-sm">Approve &amp; Ready to Send</button>}
                  <span className="text-xs text-slate-500">{rub.parts.filter((p) => p.status === "ok").length} of 4 structure steps in place · {rub.words} words</span>
                </div>
                <section>
                  <h3 className="mb-2 text-[14px]">Why this partner fits &amp; where we found it</h3>
                  <ul className="card divide-y">{sel.sources.map((s, i) => (
                    <li key={i} className="px-4 py-3"><div className="eyebrow">Checked source</div><a href={s.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-start gap-1 text-[13.5px] font-medium text-cobalt hover:underline">{s.title}<svg className="mt-1 shrink-0" width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4.5 2.5h-2v7h7v-2M7 2.5h2.5V5M9.5 2.5 5.5 6.5" /></svg></a><blockquote className="mt-1 text-[12.5px] italic text-slate-600">&ldquo;{s.quote}&rdquo;</blockquote></li>
                  ))}</ul>
                </section>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
