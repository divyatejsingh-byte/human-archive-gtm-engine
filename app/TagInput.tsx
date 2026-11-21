"use client";
import { useState } from "react";

/** A list of short values shown as removable pills. Type and press Enter or comma to add; paste a comma-separated list to add many. */
export default function TagInput({ value, onChange, placeholder = "Type and press Enter", ariaLabel }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string; ariaLabel?: string }) {
  const [draft, setDraft] = useState("");

  const add = (raw: string) => {
    const parts = raw.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return;
    const have = new Set(value.map((v) => v.toLowerCase()));
    const next = [...value];
    for (const p of parts) if (!have.has(p.toLowerCase())) { have.add(p.toLowerCase()); next.push(p); }
    onChange(next);
    setDraft("");
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 py-1.5 focus-within:border-indigo-500">
      {value.map((t, i) => (
        <span key={t + i} className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
          {t}
          <button type="button" aria-label={`Remove ${t}`} onClick={() => onChange(value.filter((_, j) => j !== i))} className="text-indigo-400 hover:text-rose-600">×</button>
        </span>
      ))}
      <input
        value={draft}
        aria-label={ariaLabel}
        placeholder={value.length ? "" : placeholder}
        onChange={(e) => (e.target.value.includes(",") ? add(e.target.value) : setDraft(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); add(draft); }
          else if (e.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1));
        }}
        onBlur={() => add(draft)}
        className="min-w-[8rem] flex-1 bg-transparent px-1 py-0.5 text-sm outline-none"
      />
    </div>
  );
}
