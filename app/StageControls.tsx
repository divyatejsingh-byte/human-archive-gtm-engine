"use client";

import { useRef, useState } from "react";

export type MarkAction = "contacted" | "converted" | "unconvert";
export type OnMark = (companyId: string, action: MarkAction, payload?: { note?: string; estimatedDealValue?: string }) => Promise<boolean>;

interface Lead {
  id: string;
  stage: string;
  conversionNote: string | null;
  estimatedDealValue: number | null;
  draft: null | { humanVerified: boolean };
}

const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

function ConvertButton({ lead, onMark, compact }: { lead: Lead; onMark: OnMark; compact?: boolean }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [note, setNote] = useState("");
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);

  function open(e: React.MouseEvent) {
    e.stopPropagation();
    const r = btn.current!.getBoundingClientRect();
    const w = 320;
    const left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8));
    const top = r.bottom + 6 + 270 > window.innerHeight ? Math.max(8, r.top - 6 - 270) : r.bottom + 6;
    setPos({ left, top });
  }
  async function confirm() {
    setSaving(true);
    const ok = await onMark(lead.id, "converted", { note, estimatedDealValue: value });
    setSaving(false);
    if (ok) { setPos(null); setNote(""); setValue(""); }
  }

  return (
    <>
      <button ref={btn} onClick={open} className={`rounded-md bg-ink font-medium text-white hover:bg-slate-700 ${compact ? "px-2 py-1 text-xs" : "px-3 py-1.5 text-sm"}`}>Mark as won</button>
      {pos && (
        <>
          <div className="fixed inset-0 z-40" onClick={(e) => { e.stopPropagation(); setPos(null); }} />
          <div className="fixed z-50 w-80 rounded-2xl border bg-white shadow-xs p-3 text-left shadow-xl" style={{ left: pos.left, top: pos.top }} onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 text-sm font-semibold">Mark as won</div>
            <label className="block text-xs text-slate-600">What happened?
              <textarea autoFocus value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="e.g. Booked 30-min discovery call with Managing Partner" className="mt-1 w-full rounded border px-2 py-1.5 text-sm" />
            </label>
            <label className="mt-2 block text-xs text-slate-600">Estimated deal value (USD, optional)
              <input type="number" min={0} value={value} onChange={(e) => setValue(e.target.value)} placeholder="e.g. 24000" className="mt-1 w-full rounded border px-2 py-1.5 text-sm" />
            </label>
            <div className="mt-3 flex justify-end gap-2">
              <button onClick={() => setPos(null)} className="rounded-md border px-3 py-1 text-sm hover:bg-slate-50">Cancel</button>
              <button onClick={confirm} disabled={saving} className="rounded-md bg-ink px-3 py-1 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50">{saving ? "Saving…" : "Confirm"}</button>
            </div>
          </div>
        </>
      )}
    </>
  );
}

/** Quick funnel controls, shared by the dashboard table and the review inspector. */
export default function StageControls({ lead, onMark, compact }: { lead: Lead; onMark: OnMark; compact?: boolean }) {
  const sz = compact ? "px-2 py-1 text-xs" : "px-3 py-1.5 text-sm";
  if (lead.stage === "qualified") {
    const ok = !!lead.draft?.humanVerified;
    return (
      <button
        onClick={(e) => { e.stopPropagation(); onMark(lead.id, "contacted"); }}
        disabled={!ok}
        title={ok ? "Use this if you sent the approved copy yourself (Gmail/Outlook)" : "Approve the draft in the inspector first"}
        className={`rounded-md border font-medium hover:bg-slate-50 disabled:opacity-40 ${sz}`}
      >Mark as contacted</button>
    );
  }
  if (lead.stage === "contacted") return <ConvertButton lead={lead} onMark={onMark} compact={compact} />;
  if (lead.stage === "converted") {
    return (
      <span className={`inline-flex flex-wrap items-center gap-2 ${compact ? "text-xs" : "text-sm"}`} title={lead.conversionNote ?? undefined}>
        <span className="font-medium text-emerald-700">✓ Won{lead.estimatedDealValue ? ` · ${money(lead.estimatedDealValue)}` : ""}</span>
        <button onClick={(e) => { e.stopPropagation(); if (window.confirm("Undo this conversion and move the lead back to Contacted?")) onMark(lead.id, "unconvert"); }} className="text-slate-400 underline hover:text-slate-700">undo</button>
      </span>
    );
  }
  return null;
}
