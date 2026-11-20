"use client";

import { useEffect, useState } from "react";

type Mode = "full" | "fast";
interface Vertical { key: string; label: string }
interface DomainCheck {
  domain: string; valid: boolean; exists: boolean; queueStatus?: string | null;
  existing?: { name: string; source: string; analyzed: boolean; scraped: boolean; enriched: boolean; hasDraft: boolean; sent: boolean } | null;
}
interface BulkResult { row: number; domain?: string; status: string; detail?: string }

const input = "w-full rounded border px-2 py-1.5 text-sm";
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
    fetch("/api/icp-config").then((r) => r.json()).then((d) => setVerticals(d.config.target_verticals));
  }, []);

  // Live domain normalization + duplicate warning.
  useEffect(() => {
    if (!f.domain.trim()) { setCheck(null); return; }
    const t = setTimeout(async () => {
      const r = await fetch(`/api/companies/custom?domain=${encodeURIComponent(f.domain)}`);
      setCheck(await r.json());
      setUpdateExisting(false);
    }, 350);
    return () => clearTimeout(t);
  }, [f.domain]);

  const rows = parseCsv(csvText);
  const set = (k: keyof typeof EMPTY, v: string) => { setF({ ...f, [k]: v }); setErrors([]); };
  const exists = !!check?.exists;
  const canSubmit = !busy && f.company_name.trim() && f.domain.trim() && (!exists || updateExisting);
  const fastLimit = 25;

  async function submitSingle() {
    setBusy(true); setErrors([]);
    const r = await fetch("/api/companies/custom", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ entry: f, mode, updateExisting }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setErrors(d.errors ?? [d.error ?? `Failed (${r.status})`]); return; }
    const w = d.warnings?.length ? ` Warnings: ${d.warnings.join("; ")}` : "";
    onDone(`${d.status === "created" ? "Added" : "Updated"} ${d.domain} (${mode === "fast" ? "fast-track" : "full pipeline"}): ${d.steps.join("; ")}.${w}`, d.companyId);
  }
  async function submitBulk() {
    setBusy(true); setErrors([]); setBulk(null);
    const r = await fetch("/api/companies/custom/bulk", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ rows, mode }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setErrors(d.errors ?? [d.error ?? `Failed (${r.status})`]); return; }
    setBulk(d);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-slate-900/50 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="my-6 w-full max-w-2xl rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b px-5 py-3">
          <h2 className="text-base font-semibold">Add company</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700" aria-label="Close">✕</button>
        </div>

        <div className="space-y-4 p-5">
          <div className="flex rounded-md border p-0.5 text-sm">
            {([["single", "Single company"], ["csv", "CSV bulk upload"]] as const).map(([k, l]) => (
              <button key={k} onClick={() => { setTab(k); setErrors([]); }} className={`flex-1 rounded px-3 py-1.5 ${tab === k ? "bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200" : "text-slate-600"}`}>{l}</button>
            ))}
          </div>

          {/* Mode toggle */}
          <div className="grid gap-2 sm:grid-cols-2">
            {([
              ["full", "Full Pipeline (Scrape + Enrich + Draft)", "Queues the domain for web/news scraping and merges your context with the evidence. Scored against your ICP; Hunter + draft run only if it qualifies."],
              ["fast", "Fast-Track Custom Lead (Skip Scrape)", "Marks it qualified now. Uses your context as the hook, runs Hunter right away (spends credits) and drafts immediately."],
            ] as const).map(([k, title, desc]) => (
              <button key={k} onClick={() => setMode(k)} className={`rounded-lg border p-3 text-left ${mode === k ? "border-cobalt bg-slate-50 ring-1 ring-cobalt" : "hover:bg-slate-50"}`}>
                <div className="text-sm font-medium">{mode === k ? "● " : "○ "}{title}</div>
                <div className="mt-1 text-xs text-slate-500">{desc}</div>
              </button>
            ))}
          </div>

          {errors.length > 0 && <ul className="list-disc rounded-lg border border-rose-200 bg-rose-50 p-3 pl-7 text-sm text-rose-800">{errors.map((e) => <li key={e}>{e}</li>)}</ul>}

          {tab === "single" ? (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm">Company name *
                  <input value={f.company_name} onChange={(e) => set("company_name", e.target.value)} className={`${input} mt-1`} />
                </label>
                <label className="text-sm">Domain *
                  <input value={f.domain} onChange={(e) => set("domain", e.target.value)} placeholder="acme.com or https://www.acme.com/about" className={`${input} mt-1`} />
                </label>
              </div>
              {check?.valid && check.domain !== f.domain.trim().toLowerCase() && <p className="-mt-1 text-xs text-slate-500">Will be saved as root domain <b>{check.domain}</b></p>}
              {check && !check.valid && <p className="-mt-1 text-xs text-rose-600">Not a valid domain</p>}
              {exists && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                  <b>{check?.domain}</b> already exists{check?.existing ? ` as “${check.existing.name}” (${check.existing.source === "custom_entry" ? "custom entry" : "scraped"}${check.existing.scraped ? ", scraped" : ""}${check.existing.analyzed ? ", analyzed" : ""}${check.existing.enriched ? ", Hunter already used" : ""}${check.existing.sent ? ", email sent" : ""})` : ""}{check?.queueStatus ? ` · queue: ${check.queueStatus}` : ""}.
                  <label className="mt-1 flex items-center gap-2"><input type="checkbox" checked={updateExisting} onChange={(e) => setUpdateExisting(e.target.checked)} /> Update the existing record with this context and re-run (Hunter is not re-charged for an already-enriched domain)</label>
                </div>
              )}
              <label className="block text-sm">Vertical
                <select value={f.vertical} onChange={(e) => set("vertical", e.target.value)} className={`${input} mt-1`}>
                  {verticals.filter((v) => v.key !== "other").map((v) => <option key={v.key} value={v.key}>{v.label}</option>)}
                  <option value="other">Other / Custom</option>
                </select>
              </label>
              <label className="block text-sm">Custom context <span className="text-xs text-slate-500">(hooks, PE/roll-up details, warm-intro context; becomes the primary email hook)</span>
                <textarea value={f.custom_context} onChange={(e) => set("custom_context", e.target.value)} rows={4} className={`${input} mt-1`} placeholder="e.g. Backed by Ridgeline Partners since 2024; just acquired Delgado Tax. Met their COO at the CPA.com summit." />
              </label>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-sm">POC name <input value={f.poc_name} onChange={(e) => set("poc_name", e.target.value)} className={`${input} mt-1`} /></label>
                <label className="text-sm">POC title <input value={f.poc_title} onChange={(e) => set("poc_title", e.target.value)} className={`${input} mt-1`} /></label>
                <label className="text-sm">POC email <input value={f.poc_email} onChange={(e) => set("poc_email", e.target.value)} className={`${input} mt-1`} /></label>
              </div>
              <p className="text-xs text-slate-500">
                Hunter: {f.poc_email ? "email-verifier on the given email." : f.poc_name ? "email-finder for the named person, then verify." : "domain-search for your target titles, then verify."}
                {mode === "full" && " In full-pipeline mode this runs later, only if the lead clears the ICP threshold."}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <input type="file" accept=".csv,text/csv" onChange={async (e) => { const file = e.target.files?.[0]; if (file) { setCsvText(await file.text()); setBulk(null); setErrors([]); } }} />
                <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(TEMPLATE)}`} download="custom-companies-template.csv" className="text-cobalt underline">Download template</a>
              </div>
              <textarea value={csvText} onChange={(e) => { setCsvText(e.target.value); setBulk(null); }} rows={6} spellCheck={false} placeholder={TEMPLATE} className={`${input} font-mono text-xs`} />
              <p className="text-xs text-slate-500">Columns: company_name, domain (required); vertical (key or label), custom_context, poc_name, poc_title, poc_email (optional). Existing domains are skipped, never overwritten. Limits: {mode === "fast" ? `${fastLimit} rows per fast-track upload (each row spends Hunter credits)` : "500 rows for full pipeline"}.</p>
              {rows.length > 0 && !bulk && (
                <div className="max-h-44 overflow-auto rounded border text-xs">
                  <div className="sticky top-0 bg-slate-50 px-2 py-1 font-medium">{rows.length} rows parsed{mode === "fast" && rows.length > fastLimit ? ` (over the ${fastLimit}-row fast-track limit)` : ""}</div>
                  <table className="w-full"><tbody>{rows.slice(0, 50).map((r, i) => (
                    <tr key={i} className="border-t"><td className="px-2 py-1">{r.company_name || <span className="text-rose-600">missing name</span>}</td><td className="px-2">{r.domain || <span className="text-rose-600">missing domain</span>}</td><td className="px-2 text-slate-500">{r.vertical}</td><td className="px-2 text-slate-500">{r.poc_email || r.poc_name}</td></tr>
                  ))}</tbody></table>
                </div>
              )}
              {bulk && (
                <div className="rounded border text-xs">
                  <div className="bg-slate-50 px-2 py-1 font-medium">Added {bulk.summary.added} · skipped {bulk.summary.skipped} · invalid {bulk.summary.invalid} · errors {bulk.summary.errors}</div>
                  <div className="max-h-44 overflow-auto"><table className="w-full"><tbody>{bulk.results.map((r) => (
                    <tr key={r.row} className="border-t"><td className="px-2 py-1">#{r.row}</td><td className="px-2">{r.domain}</td><td className={`px-2 ${["invalid", "error"].includes(r.status) ? "text-rose-600" : r.status === "skipped" ? "text-amber-700" : "text-emerald-700"}`}>{r.status}</td><td className="px-2 text-slate-500">{r.detail}</td></tr>
                  ))}</tbody></table></div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t px-5 py-3">
          {bulk ? (
            <button onClick={() => onDone(`Bulk upload: added ${bulk.summary.added}, skipped ${bulk.summary.skipped}, invalid ${bulk.summary.invalid}${mode === "full" ? ". Run the batch to process queued domains." : ""}`)} className="rounded-md bg-ink px-4 py-1.5 text-sm text-white">Done</button>
          ) : (
            <>
              <button onClick={onClose} className="rounded-md border px-4 py-1.5 text-sm hover:bg-slate-50">Cancel</button>
              {tab === "single" ? (
                <button onClick={submitSingle} disabled={!canSubmit} className="rounded-md bg-ink px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-40">
                  {busy ? "Working…" : mode === "fast" ? "Fast-track lead" : "Queue full pipeline"}
                </button>
              ) : (
                <button onClick={submitBulk} disabled={busy || !rows.length} className="rounded-md bg-ink px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-40">
                  {busy ? "Working…" : `Upload ${rows.length || ""} ${mode === "fast" ? "(fast-track)" : "(full pipeline)"}`}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
