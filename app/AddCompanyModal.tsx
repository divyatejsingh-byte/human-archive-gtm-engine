"use client";

import { useEffect, useState } from "react";
import { useEscape } from "./useEscape";

type Mode = "full" | "fast";
interface Vertical { key: string; label: string }
interface DomainCheck {
  domain: string; valid: boolean; exists: boolean; queueStatus?: string | null;
  existing?: { name: string; source: string; analyzed: boolean; scraped: boolean; enriched: boolean; hasDraft: boolean; sent: boolean } | null;
}
interface BulkResult { row: number; domain?: string; status: string; detail?: string }

const input = "w-full rounded-xl border px-3 py-2 text-sm text-ink";
const EMPTY = { company_name: "", domain: "", vertical: "other", custom_context: "", poc_name: "", poc_title: "", poc_email: "" };
const ALIASES: Record<string, string> = {
  company: "company_name", name: "company_name", website: "domain", url: "domain", context: "custom_context", hook: "custom_context",
  contact_name: "poc_name", contact_title: "poc_title", contact_email: "poc_email", email: "poc_email", title: "poc_title",
};
const TEMPLATE = "company_name,domain,vertical,custom_context,poc_name,poc_title,poc_email\nAcme Tax Group,acmetax.com,accounting_tax,\"PE-backed roll-up; acquired 3 firms in 2025\",Jane Doe,Managing Partner,\n";

/** Minimal RFC-4180 CSV parser (quotes, escaped quotes, commas/newlines inside quotes). */
function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cur); cur = ""; if (row.some((x) => x.trim())) rows.push(row); row = []; }
    else cur += c;
  }
  row.push(cur);
  if (row.some((x) => x.trim())) rows.push(row);
  if (rows.length < 2) return [];
  const head = rows[0].map((h) => { const k = h.trim().toLowerCase().replace(/[\s-]+/g, "_"); return ALIASES[k] ?? k; });
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? "").trim()])));
}

export default function AddCompanyModal({ onClose, onDone }: { onClose: () => void; onDone: (msg: string, companyId?: string) => void }) {
  useEscape(true, onClose);
  const [tab, setTab] = useState<"single" | "csv">("single");
  const [mode, setMode] = useState<Mode>("full");
  const [verticals, setVerticals] = useState<Vertical[]>([]);
  const [f, setF] = useState(EMPTY);
  const [check, setCheck] = useState<DomainCheck | null>(null);
  const [updateExisting, setUpdateExisting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [csvText, setCsvText] = useState("");
  const [bulk, setBulk] = useState<{ summary: Record<string, number>; results: BulkResult[] } | null>(null);

  useEffect(() => {
    fetch("/api/icp-config").then((r) => (r.ok ? r.json() : null)).then((d) => { if (d?.config?.target_verticals) setVerticals(d.config.target_verticals); }).catch(() => {});
  }, []);

  // Live domain normalization + duplicate warning.
  useEffect(() => {
    if (!f.domain.trim()) { setCheck(null); return; }
    let stale = false; // a slow answer for an earlier spelling of the address must not replace the answer for what is typed now
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/companies/custom?domain=${encodeURIComponent(f.domain)}`);
        if (!r.ok) return;
        const d = await r.json();
        if (stale) return;
        setCheck(d);
        setUpdateExisting(false);
      } catch { /* the check is a convenience; the server checks again on submit */ }
    }, 350);
    return () => { stale = true; clearTimeout(t); };
  }, [f.domain]);

  const rows = parseCsv(csvText);
  const set = (k: keyof typeof EMPTY, v: string) => { setF({ ...f, [k]: v }); setErrors([]); };
  const exists = !!check?.exists;
  const canSubmit = !busy && f.company_name.trim() && f.domain.trim() && (!exists || updateExisting);
  const fastLimit = 25;

  async function submitSingle() {
    setBusy(true); setErrors([]);
    let r: Response; let d: Record<string, any> = {};
    try {
      r = await fetch("/api/companies/custom", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ entry: f, mode, updateExisting }) });
      d = await r.json().catch(() => ({}));
    } catch { setBusy(false); setErrors(["Could not reach the server. Check your connection and try again."]); return; }
    setBusy(false);
    if (!r.ok) { setErrors(d.errors ?? [d.error ?? `Failed (${r.status})`]); return; }
    const w = d.warnings?.length ? ` Warnings: ${d.warnings.join("; ")}` : "";
    onDone(`${d.status === "created" ? "Added" : "Updated"} ${d.domain} (${mode === "fast" ? "went straight to outreach" : "checked first"}): ${d.steps.join("; ")}.${w}`, d.companyId);
  }
  async function submitBulk() {
    setBusy(true); setErrors([]); setBulk(null);
    let r: Response; let d: Record<string, any> = {};
    try {
      r = await fetch("/api/companies/custom/bulk", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ rows, mode }) });
      d = await r.json().catch(() => ({}));
    } catch { setBusy(false); setErrors(["Could not reach the server. Check your connection and try again."]); return; }
    setBusy(false);
    if (!r.ok) { setErrors(d.errors ?? [d.error ?? `Failed (${r.status})`]); return; }
    setBulk(d as unknown as { summary: Record<string, number>; results: BulkResult[] });
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Add a company" className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-ink/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="my-6 w-full max-w-2xl rounded-2xl bg-surface shadow-lift">
        <div className="flex items-center justify-between border-b px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold">Add a company</h2>
            <p className="text-xs text-slate-500">Know a company you want to reach? Add it by hand and we take it from there.</p>
          </div>
          <button onClick={onClose} className="rounded-full px-2.5 py-1 text-lg leading-none text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close">&times;</button>
        </div>

        <div className="space-y-4 p-6">
          <div className="flex gap-1 rounded-full bg-slate-100 p-1 text-sm">
            {([["single", "One company"], ["csv", "Upload a spreadsheet"]] as const).map(([k, l]) => (
              <button key={k} onClick={() => { setTab(k); setErrors([]); }} className={`flex-1 rounded-full px-3 py-1.5 transition ${tab === k ? "bg-accent font-medium text-white shadow-card" : "text-slate-600 hover:text-ink"}`}>{l}</button>
            ))}
          </div>

          {/* Mode toggle */}
          <div className="grid gap-2 sm:grid-cols-2">
            {([
              ["full", "Check it first (recommended)", "We read their website and recent news, then score the company against your audience. We only find contacts and write an email if it fits."],
              ["fast", "Skip straight to outreach", "Treats it as a good fit right away, uses your note as the opening of the email, finds contacts now (uses free searches) and writes the email immediately."],
            ] as const).map(([k, title, desc]) => (
              <button key={k} onClick={() => setMode(k)} aria-pressed={mode === k} className={`rounded-2xl border p-4 text-left transition ${mode === k ? "border-accent bg-tint ring-1 ring-accent" : "hover:bg-slate-50"}`}>
                <div className="flex items-center gap-2 text-sm font-medium text-ink"><span aria-hidden="true" className={`inline-block h-3 w-3 rounded-full border-2 ${mode === k ? "border-accent bg-accent" : "border-slate-300"}`} />{title}</div>
                <div className="mt-1 text-xs text-slate-500">{desc}</div>
              </button>
            ))}
          </div>

          {errors.length > 0 && <ul className="list-disc rounded-2xl border border-rose-200 bg-rose-50 p-3 pl-7 text-sm text-rose-700">{errors.map((e) => <li key={e}>{e}</li>)}</ul>}

          {tab === "single" ? (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm">Company name (required)
                  <input value={f.company_name} onChange={(e) => set("company_name", e.target.value)} className={`${input} mt-1`} />
                </label>
                <label className="text-sm">Website (required)
                  <input value={f.domain} onChange={(e) => set("domain", e.target.value)} placeholder="acme.com" className={`${input} mt-1`} />
                </label>
              </div>
              {check?.valid && check.domain !== f.domain.trim().toLowerCase() && <p className="-mt-1 text-xs text-slate-500">We will save it as <b>{check.domain}</b></p>}
              {check && !check.valid && <p className="-mt-1 text-xs text-rose-600">That does not look like a website address</p>}
              {exists && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-700">
                  <b>{check?.domain}</b> is already in your list{check?.existing ? ` as “${check.existing.name}” (${check.existing.source === "custom_entry" ? "added by you" : "found for you"}${check.existing.scraped ? ", website read" : ""}${check.existing.analyzed ? ", scored" : ""}${check.existing.enriched ? ", contacts already searched" : ""}${check.existing.sent ? ", email sent" : ""})` : ""}{check?.queueStatus ? ` · status: ${check.queueStatus}` : ""}.
                  <label className="mt-1 flex items-center gap-2"><input type="checkbox" checked={updateExisting} onChange={(e) => setUpdateExisting(e.target.checked)} /> Update the existing entry with this note and run it again (we will not search for contacts twice)</label>
                </div>
              )}
              <label className="block text-sm">Industry
                <select value={f.vertical} onChange={(e) => set("vertical", e.target.value)} className={`${input} mt-1`}>
                  {verticals.filter((v) => v.key !== "other").map((v) => <option key={v.key} value={v.key}>{v.label}</option>)}
                  <option value="other">Other</option>
                </select>
              </label>
              <label className="block text-sm">Your note <span className="text-xs text-slate-500">(anything that makes the email feel personal: news, who you know there, why now. It becomes the opening of the email)</span>
                <textarea value={f.custom_context} onChange={(e) => set("custom_context", e.target.value)} rows={4} className={`${input} mt-1`} placeholder="e.g. Backed by Ridgeline Partners since 2024; just acquired Delgado Tax. Met their COO at the CPA.com summit." />
              </label>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-sm">Contact name (optional) <input value={f.poc_name} onChange={(e) => set("poc_name", e.target.value)} className={`${input} mt-1`} /></label>
                <label className="text-sm">Contact job title (optional) <input value={f.poc_title} onChange={(e) => set("poc_title", e.target.value)} className={`${input} mt-1`} /></label>
                <label className="text-sm">Contact email (optional) <input value={f.poc_email} onChange={(e) => set("poc_email", e.target.value)} className={`${input} mt-1`} /></label>
              </div>
              <p className="text-xs text-slate-500">
                {f.poc_email ? "We will double-check the email you gave us." : f.poc_name ? "We will look for this person's email and double-check it." : "We will look for the right person to contact and double-check their email."}
                {mode === "full" && " This happens later, and only if the company fits your audience."}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <input type="file" accept=".csv,text/csv" onChange={async (e) => { const file = e.target.files?.[0]; if (file) { setCsvText(await file.text()); setBulk(null); setErrors([]); } }} />
                <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(TEMPLATE)}`} download="custom-companies-template.csv" className="font-medium text-accent-text underline">Download the example sheet</a>
              </div>
              <textarea value={csvText} onChange={(e) => { setCsvText(e.target.value); setBulk(null); }} rows={6} spellCheck={false} placeholder={TEMPLATE} className={`${input} font-mono text-xs`} />
              <p className="text-xs text-slate-500">Column headings: company_name and domain are required; vertical (industry), custom_context (your note), poc_name, poc_title and poc_email are optional. Companies you already have are skipped, never overwritten. Limit: {mode === "fast" ? `${fastLimit} rows when skipping straight to outreach (each row uses free contact searches)` : "500 rows"}.</p>
              {rows.length > 0 && !bulk && (
                <div className="max-h-44 overflow-auto rounded-2xl border text-xs">
                  <div className="sticky top-0 bg-slate-50 px-2 py-1 font-medium">{rows.length} rows parsed{mode === "fast" && rows.length > fastLimit ? ` (over the ${fastLimit}-row limit)` : ""}</div>
                  <table className="w-full"><tbody>{rows.slice(0, 50).map((r, i) => (
                    <tr key={i} className="border-t"><td className="px-2 py-1">{r.company_name || <span className="text-rose-600">name missing</span>}</td><td className="px-2">{r.domain || <span className="text-rose-600">website missing</span>}</td><td className="px-2 text-slate-500">{r.vertical}</td><td className="px-2 text-slate-500">{r.poc_email || r.poc_name}</td></tr>
                  ))}</tbody></table>
                </div>
              )}
              {bulk && (
                <div className="overflow-hidden rounded-2xl border text-xs">
                  <div className="bg-slate-50 px-2 py-1 font-medium">Added {bulk.summary.added} · skipped {bulk.summary.skipped} · invalid {bulk.summary.invalid} · errors {bulk.summary.errors}</div>
                  <div className="max-h-44 overflow-auto"><table className="w-full"><tbody>{bulk.results.map((r) => (
                    <tr key={r.row} className="border-t"><td className="px-2 py-1">#{r.row}</td><td className="px-2">{r.domain}</td><td className={`px-2 ${["invalid", "error"].includes(r.status) ? "text-rose-600" : r.status === "skipped" ? "text-amber-700" : "text-emerald-700"}`}>{r.status}</td><td className="px-2 text-slate-500">{r.detail}</td></tr>
                  ))}</tbody></table></div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t px-6 py-4">
          {bulk ? (
            <button onClick={() => onDone(`Bulk upload: added ${bulk.summary.added}, skipped ${bulk.summary.skipped}, invalid ${bulk.summary.invalid}${mode === "full" ? ". Run the next batch to read the new websites." : ""}`)} className="btn-accent px-5 py-2 text-sm">Done</button>
          ) : (
            <>
              <button onClick={onClose} className="btn-secondary px-4 py-2 text-sm">Cancel</button>
              {tab === "single" ? (
                <button onClick={submitSingle} disabled={!canSubmit} className="btn-accent px-5 py-2 text-sm">
                  {busy ? "Adding…" : mode === "fast" ? "Add and go straight to outreach" : "Add and check it"}
                </button>
              ) : (
                <button onClick={submitBulk} disabled={busy || !rows.length} className="btn-accent px-5 py-2 text-sm">
                  {busy ? "Adding…" : `Add ${rows.length || ""} ${rows.length === 1 ? "company" : "companies"}`}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
