"use client";

import { useState } from "react";
import type { IcpCriteria } from "../config/icp-rules";
import type { AssistResult, ChatTurn, ProposedChange } from "../lib/icp-assist";

const EXAMPLE = "Mid-sized US law firms with 3+ offices and a small marketing team, no AmLaw 50";

/**
 * Conversational ICP builder. Sends the user's words to /api/icp-config/assist and shows what the assistant understood as a small
 * before/after list. Nothing is saved here: "Apply to form" hands the changes to the form, and the page's Save button does the rest.
 */
export default function IcpChat({
  criteria,
  industries,
  onApply,
  onAddSector,
  onAddKeyword,
}: {
  criteria: IcpCriteria;
  industries: string[];
  onApply: (changes: ProposedChange[]) => void;
  onAddSector: (label: string) => void;
  onAddKeyword: (keyword: string) => void;
}) {
  const [text, setText] = useState("");
  const [history, setHistory] = useState<ChatTurn[]>([]);
  const [result, setResult] = useState<AssistResult | null>(null);
  const [asked, setAsked] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [used, setUsed] = useState<Set<string>>(new Set());

  async function send() {
    const message = text.trim();
    if (!message || busy) return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/icp-config/assist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message, history, current: { criteria, industries } }),
      });
      const data = await r.json();
      if (!r.ok) { setError(data.error || "Something went wrong. Try again."); return; }
      setResult(data as AssistResult);
      setAsked(message);
      setUsed(new Set());
      setHistory((h) => [...h, { role: "user" as const, text: message }, { role: "assistant" as const, text: (data as AssistResult).reply }].slice(-8));
      setText("");
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const apply = () => {
    if (!result) return;
    onApply(result.changes);
    setResult(null);
  };
  const dismiss = () => setResult(null);
  const suggestions = result?.suggestions;
  const chips = [
    ...(suggestions?.sectors ?? []).map((label) => ({ id: `s:${label}`, label, kind: "Industry" as const })),
    ...(suggestions?.keywords ?? []).map((label) => ({ id: `k:${label}`, label, kind: "Keyword" as const })),
  ].filter((c) => !used.has(c.id));

  return (
    <div className="card p-5">
      <label htmlFor="icp-chat-input" className="block text-sm font-medium text-ink">Who do you want to sell to?</label>
      <textarea
        id="icp-chat-input"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(); } }}
        rows={3}
        maxLength={1200}
        placeholder={EXAMPLE}
        className="mt-2 w-full rounded-lg border px-3 py-2 text-sm"
      />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" onClick={send} disabled={busy || !text.trim()} className="btn-primary px-4 py-1.5 text-sm">{busy ? "Reading…" : result || history.length ? "Send" : "Suggest changes"}</button>
        {!text && !history.length && <button type="button" onClick={() => setText(EXAMPLE)} className="text-sm text-slate-600 underline underline-offset-2 hover:text-ink">Use an example</button>}
        <span className="text-xs text-slate-500">Nothing is saved until you press Save below.</span>
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      {result && (
        <div className="mt-6 space-y-4 border-t pt-5" aria-live="polite">
          {asked && <p className="text-xs text-slate-500">You wrote: {asked}</p>}
          <p className="text-sm text-ink">{result.reply}</p>
          {result.notice && <p className="text-sm text-slate-600"><span className="pill pill-warn mr-2">Basic mode</span>{result.notice}</p>}

          {result.changes.length > 0 ? (
            <div>
              <p className="eyebrow">Proposed changes</p>
              <ul className="mt-2 divide-y rounded-lg border">
                {result.changes.map((c) => (
                  <li key={c.field} className="grid gap-1 px-3 py-2 text-sm sm:grid-cols-[200px_1fr] sm:gap-4">
                    <span className="font-medium text-ink">{c.label}</span>
                    {c.mode === "add" ? (
                      <span className="text-slate-700">Add: {c.add?.join(", ")}</span>
                    ) : (
                      <span className="text-slate-700"><span className="text-slate-500">{c.before}</span> <span aria-hidden>to</span><span className="sr-only">changes to</span> {c.after}</span>
                    )}
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={apply} className="btn-primary px-4 py-1.5 text-sm">Apply to form</button>
                <button type="button" onClick={dismiss} className="btn-secondary px-4 py-1.5 text-sm">Dismiss</button>
              </div>
            </div>
          ) : (
            <div><button type="button" onClick={dismiss} className="btn-secondary px-4 py-1.5 text-sm">Dismiss</button></div>
          )}

          {result.warnings.length > 0 && (
            <ul className="space-y-1 text-sm text-slate-600">
              {result.warnings.map((w) => <li key={w}>{w}</li>)}
            </ul>
          )}

          {chips.length > 0 && (
            <div>
              <p className="eyebrow">Worth considering</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {chips.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    title={`Add ${c.kind.toLowerCase()} to the form`}
                    onClick={() => { (c.kind === "Industry" ? onAddSector : onAddKeyword)(c.label); setUsed((u) => new Set(u).add(c.id)); }}
                    className="pill pill-brand cursor-pointer hover:bg-indigo-100"
                  >
                    + {c.label} <span className="text-slate-500">({c.kind.toLowerCase()})</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
