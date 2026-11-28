"use client";
import { useMemo, useState } from "react";
import { analyzeEmail } from "@/lib/email-rubric";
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
      <div className="eyebrow">Step 06</div>
      <h1 className="page-title mt-1">Channel Partners</h1>
      <p className="page-lead">Agencies and consultancies that serve law firms and could co-sell Sortment. Each fact comes from the partner&apos;s own pages.</p>
      {focusName && <p className="mt-3 text-[13px] text-slate-600">Introducing <b className="font-medium text-ink">{focusName}</b> to a partner: open one below.</p>}

      {!partners.length ? (
        <div className="card section p-8 text-center text-slate-600">No verified partner records are loaded.</div>
      ) : (
        <div className="section grid gap-8 lg:grid-cols-[1fr_1fr]">
          <div className="card min-w-0 overflow-hidden">
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b"><th className="px-4 py-2.5 font-medium">Partner</th><th className="font-medium">Type</th><th className="pr-4 text-right font-medium">Fit</th></tr></thead>
              <tbody>
                {partners.map((p) => (
                  <tr key={p.id} onClick={() => open(p)} className={`cursor-pointer border-b last:border-0 hover:bg-slate-50 ${sel?.id === p.id ? "bg-slate-100" : ""}`}>
                    <td className="px-4 py-3"><div className="font-medium text-ink">{p.name}</div><div className="text-xs text-slate-500">{p.location || p.domain}</div></td>
                    <td className="pr-2 text-xs text-slate-600">{p.typeLabel}</td>
                    <td className="pr-4 text-right font-semibold tabular-nums text-ink">{p.score}</td>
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
                  <h3 className="mb-2 text-[13.5px]">Why it fits ({sel.score} of 100)</h3>
                  <ul className="space-y-1.5 text-[12.5px]">{sel.criteria.map((c) => <li key={c.id} className="flex gap-2"><span className="w-12 shrink-0 font-mono tabular-nums text-slate-500">{c.points}/{c.max}</span><span className="text-slate-700"><span className="font-medium text-ink">{c.name}.</span> {c.reason}</span></li>)}</ul>
                </section>
                <section className="card divide-y">
                  <div className="px-4 py-2.5 text-[13px]"><span className="mr-3 text-slate-500">To</span>{sel.leader ? <span className="text-ink"><b className="font-medium">{sel.leader.name}</b>, {sel.leader.title} <span className="text-slate-500">(email not looked up)</span></span> : <span className="text-slate-500">No named contact on the pages checked</span>}</div>
                  <input value={subject} onChange={(e) => setSubject(e.target.value)} disabled={!!approved[sel.id]} className="w-full border-0 bg-transparent px-4 py-2.5 text-[14px] font-medium text-ink focus:shadow-none" aria-label="Subject" />
                  <textarea value={body} onChange={(e) => setBody(e.target.value)} disabled={!!approved[sel.id]} rows={11} className="w-full rounded-none border-0 px-4 py-3 text-[14px] leading-relaxed focus:shadow-none" aria-label="Email body" />
                </section>
                <div className="flex flex-wrap items-center gap-3">
                  {approved[sel.id] ? <><span className="pill pill-ok">Approved and locked</span><button onClick={() => setApproved((m) => ({ ...m, [sel.id]: false }))} className="text-sm text-slate-600 underline">Unlock to edit</button></>
                    : <button onClick={() => { setApproved((m) => ({ ...m, [sel.id]: true })); onToast({ msg: "Approved and locked (demo: nothing is ever sent)." }); }} className="btn-primary px-5 py-2.5 text-sm">Approve &amp; Queue Send</button>}
                  <span className="text-xs text-slate-500">{rub.parts.filter((p) => p.status === "ok").length} of 4 structure steps in place · {rub.words} words</span>
                </div>
                <section>
                  <h3 className="mb-2 text-[13.5px]">Grounded sources</h3>
                  <ul className="card divide-y">{sel.sources.map((s, i) => (
                    <li key={i} className="px-4 py-3"><div className="eyebrow">Verified demo dataset record</div><a href={s.url} target="_blank" rel="noreferrer" className="mt-1 block text-[13.5px] font-medium text-cobalt hover:underline">{s.title}</a><blockquote className="mt-1 text-[12.5px] italic text-slate-600">&ldquo;{s.quote}&rdquo;</blockquote></li>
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
