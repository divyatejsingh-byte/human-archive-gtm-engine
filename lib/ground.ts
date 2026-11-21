import { detectHq, detectWarehouse, parseEmployees, parseRevenueM } from "./signals";
import type { Facts } from "./types";

/**
 * Anti-hallucination checks. A language model may only keep a number or claim if it can point at the exact words that support it.
 * Anything that cannot be verified is thrown away (reset to "unknown") rather than trusted.
 */

const norm = (s: string) => s.toLowerCase().replace(/[“”"'’`]/g, "").replace(/\s+/g, " ").trim();
const quoted = (hay: string, q?: string) => !!q && norm(q).length >= 8 && hay.includes(norm(q));

export interface Evidence { employee_count: string; revenue: string; hq_country: string; data_warehouse: string }

/**
 * Verify each firmographic the model returned. The model must quote the supporting sentence (verbatim, from the scraped text);
 * the quote must (1) exist in the evidence and (2) itself say the claimed value. Otherwise the value is reset.
 */
export function groundFacts(f: Facts & { evidence?: Evidence }, texts: string[]): { facts: Facts; dropped: string[] } {
  const hay = norm(texts.join("\n"));
  const ev = f.evidence ?? { employee_count: "", revenue: "", hq_country: "", data_warehouse: "" };
  const out: Facts = { ...f };
  delete (out as Facts & { evidence?: Evidence }).evidence;
  const dropped: string[] = [];

  if (out.employee_count > 0) {
    const n = parseEmployees(ev.employee_count ?? "");
    if (!quoted(hay, ev.employee_count) || n !== Math.round(out.employee_count)) { dropped.push(`employee_count ${out.employee_count}`); out.employee_count = 0; out.estimated_headcount = "unknown"; }
  }
  if (out.annual_revenue_usd_millions > 0) {
    const r = parseRevenueM(ev.revenue ?? "");
    const ok = quoted(hay, ev.revenue) && r != null && Math.abs(r - out.annual_revenue_usd_millions) / out.annual_revenue_usd_millions <= 0.02;
    if (!ok) { dropped.push(`revenue ${out.annual_revenue_usd_millions}M`); out.annual_revenue_usd_millions = 0; out.revenue_basis = "unknown"; }
  }
  if (out.hq_country && out.hq_country !== "unknown") {
    const q = ev.hq_country ?? "";
    const claim = out.hq_country;
    const said = detectHq(q);
    const ok = quoted(hay, q) && (claim === "US" ? said === "US" || /united states|\busa\b|u\.s\./i.test(q) : norm(q).includes(norm(claim)) || said === claim);
    if (!ok) { dropped.push(`hq_country ${claim}`); out.hq_country = "unknown"; }
  }
  if (out.has_data_warehouse === "yes") {
    const q = ev.data_warehouse ?? "";
    if (!quoted(hay, q) || detectWarehouse(q).length === 0) { dropped.push("data_warehouse"); out.has_data_warehouse = "not_detected"; out.data_warehouse_evidence = ""; }
  }
  return { facts: out, dropped };
}

/** Figures (numbers, %, $) in a drafted email that do not appear anywhere in the evidence the model was given. */
export function ungroundedFigures(draftText: string, context: string): string[] {
  const ctx = context.toLowerCase().replace(/,/g, "");
  const bad = new Set<string>();
  const re = /\$?\d[\d,]*(?:\.\d+)?\s?(?:%|million|billion|m\b|k\b|-minute|\s?minutes?)?/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(draftText))) {
    const tok = m[0].trim();
    if (/minute/i.test(tok)) continue; // "15-minute look" is a call-to-action, not a claim
    const num = tok.replace(/[^0-9.]/g, "");
    if (!num || parseFloat(num) < 10) continue; // small counts like "two", "3 offices" are checked by the model rules
    if (!ctx.includes(num)) bad.add(tok);
  }
  return [...bad];
}
