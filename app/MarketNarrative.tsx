"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SECTORS, ageText, type Narrative, type NarrativePart, type SectorId } from "../lib/market-narrative";

interface Reply { narrative: Narrative; generatedAt: string | null; cached: boolean; stale: boolean; gemini: boolean; cacheError?: string }

/**
 * The four-part, ICP-driven market narrative for one sector, with a segmented control to switch sector.
 * Everything shown is written from stored data only (see lib/market-narrative.ts). `readOnly` (demo mode) never calls Gemini:
 * it shows the saved narrative if there is one, otherwise the plain summary built from the stored data.
 */
export default function MarketNarrative({ sector, onSector, readOnly, version, setToast }: {
  sector: SectorId; onSector: (s: SectorId) => void; readOnly: boolean; version: string; setToast: (t: { msg: string; err?: boolean }) => void;
}) {
  const [reply, setReply] = useState<Reply | null>(null);
  const [loading, setLoading] = useState(true);
  const [writing, setWriting] = useState(false);
  const [failed, setFailed] = useState(false);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const my = ++seq.current;
    setLoading(true); setFailed(false);
    try {
      const r = await fetch(`/api/competitors/narrative?sector=${sector}`, { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      const d = (await r.json()) as Reply;
      if (my === seq.current) setReply(d);
    } catch {
      if (my === seq.current) { setReply(null); setFailed(true); }
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, [sector]);
  useEffect(() => { load(); }, [load, version]);

  async function refresh() {
    if (readOnly || writing) return;
    setWriting(true);
    try {
      const r = await fetch("/api/competitors/narrative", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sector }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setToast({ msg: d.error ?? `Could not refresh the narrative (${r.status})`, err: true }); return; }
      seq.current++;
      setReply(d as Reply);
      if (d.cacheError) setToast({ msg: d.cacheError, err: true });
    } finally {
      setWriting(false);
    }
  }

  const n = reply?.narrative;
  const status = !reply ? "" : reply.cached
    ? `${n?.mode === "ai" ? "Written by Gemini" : "Plain summary"} ${ageText(reply.generatedAt)}${reply.stale ? ", before the latest data changes" : ""}`
    : "Plain summary of the stored data, not saved yet";

  return (
    <section aria-label="Market narrative">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div role="group" aria-label="Sector" className="inline-flex rounded-lg border bg-slate-100 p-0.5">
          {SECTORS.map((s) => (
            <button key={s.id} type="button" onClick={() => onSector(s.id)} aria-pressed={sector === s.id}
              className={`rounded-md px-3 py-1.5 text-sm transition-colors ${sector === s.id ? "border bg-surface font-medium text-ink" : "border border-transparent text-slate-600 hover:text-ink"}`}>
              {s.label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-meta">
          {status && <span>{status}</span>}
          {!readOnly && (
            <button type="button" onClick={refresh} disabled={writing || loading} className="btn-secondary px-3 py-1.5 text-sm"
              title={reply?.gemini ? "Write the four parts again from the stored data" : "Gemini is not set up, so this rebuilds the plain summary and saves it"}>
              {writing ? "Writing…" : "Refresh narrative"}
            </button>
          )}
        </div>
      </div>
      {readOnly && <p className="mt-3 text-xs text-meta">Demo mode: this shows the saved narrative, or a plain summary of the stored data. Nothing is generated.</p>}
      {n?.note && <p className="mt-3 text-xs text-meta">{n.note}</p>}

      <div className="card mt-6 divide-y" aria-busy={loading}>
        {loading && !n && <p className="p-6 text-sm text-meta sm:p-8">Reading the stored data…</p>}
        {failed && <p className="p-6 text-sm text-meta sm:p-8">The narrative could not be loaded. Reload the page, or check that you are signed in.</p>}
        {n?.parts.map((p, i) => <Part key={p.id} index={i + 1} part={p} faded={loading} />)}
      </div>
    </section>
  );
}

function Part({ index, part, faded }: { index: number; part: NarrativePart; faded: boolean }) {
  return (
    <article className={`p-6 transition-opacity sm:p-8 ${faded ? "opacity-60" : ""}`}>
      <div className="eyebrow">{String(index).padStart(2, "0")}</div>
      <h3 className="mt-1 text-base font-medium">{part.title}</h3>

      {part.empty ? (
        <div className="mt-3 max-w-2xl space-y-2 text-[14.5px]">
          <p className="text-meta">{part.sentences[0]}</p>
          {part.howTo && <p className="text-xs text-meta">How to get it: {part.howTo}</p>}
        </div>
      ) : (
        <>
          <div className="mt-3 max-w-2xl space-y-2 text-[14.5px] leading-relaxed text-body">
            {part.sentences.map((s, i) => <p key={i}>{s}</p>)}
          </div>
          {part.wedge && (
            <div className="mt-4 max-w-2xl">
              <div className="eyebrow">Recommended wedge</div>
              <p className="mt-1 text-[14.5px] font-medium text-ink">{part.wedge}</p>
            </div>
          )}
          {part.basedOn.length > 0 && (
            <div className="mt-5 max-w-2xl">
              <div className="eyebrow">Based on</div>
              <ul className="mt-1.5 space-y-0.5 text-xs text-meta">
                {part.basedOn.map((b, i) => (
                  <li key={i}>{b.url ? <a href={b.url} target="_blank" rel="noreferrer" className="text-cobalt hover:underline">{b.label}</a> : b.label}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </article>
  );
}
