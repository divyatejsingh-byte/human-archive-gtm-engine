import { geminiGrounded, GroundedAnswer, GroundedSource } from "./gemini";
import { detectHq, parseEmployees, parseRevenueM } from "./signals";

/**
 * Google-Search-grounded firmographics (headquarters, employees, revenue), used only for the values the website itself did not state.
 * A value is kept ONLY when: it sits on an answer line Google marked as backed by search results, its quote contains the number,
 * and the number is parsed back from the quote. Otherwise it stays unknown. Every kept value carries its quote and source pages.
 */

export interface GroundedValue<T> { value: T; quote: string; sources: GroundedSource[] }
export interface GroundedFirmo {
  searched: true;
  hq_country?: GroundedValue<string>;
  employee_count?: GroundedValue<number>;
  revenue_usd_m?: GroundedValue<number>;
  /** Every page Google cited for this search (audit trail). */
  sources: GroundedSource[];
  note?: string;
}

const US_STATES = [
  "alabama", "alaska", "arizona", "arkansas", "california", "colorado", "connecticut", "delaware", "florida", "georgia", "hawaii", "idaho",
  "illinois", "indiana", "iowa", "kansas", "kentucky", "louisiana", "maine", "maryland", "massachusetts", "michigan", "minnesota",
  "mississippi", "missouri", "montana", "nebraska", "nevada", "new hampshire", "new jersey", "new mexico", "new york", "north carolina",
  "north dakota", "ohio", "oklahoma", "oregon", "pennsylvania", "rhode island", "south carolina", "south dakota", "tennessee", "texas",
  "utah", "vermont", "virginia", "washington", "west virginia", "wisconsin", "wyoming", "district of columbia",
];
const US_ABBR = new Set("AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC".split(" "));

const PROMPT_SYSTEM = `You have Google Search. Find facts about ONE company and answer using only what search results state. Never estimate, compute or guess.
Reply with ONLY these lines (omit a line if the facts are not found; reply NOT FOUND if none are):
HQ: <City, State or Country> | QUOTE: "<a sentence copied from a search result that states the headquarters>"
EMPLOYEES: <integer> | QUOTE: "<a sentence copied from a search result that states the employee count>"
REVENUE_USD_MILLIONS: <number> | QUOTE: "<a sentence copied from a search result that states annual revenue>"
The company is identified by its domain; ignore similarly named companies.`;

const norm = (s: string) => s.toLowerCase().replace(/[“”"'’`]/g, "").replace(/\s+/g, " ").trim();

function lineMatch(text: string, key: string) {
  const m = text.match(new RegExp(`^\\s*${key}\\s*:\\s*(.+?)\\s*\\|\\s*QUOTE\\s*:\\s*["“]?(.+?)["”]?\\s*$`, "im"));
  return m ? { value: m[1].trim(), quote: m[2].trim(), line: m[0].trim() } : null;
}

/** Sources backing an answer line: the union of citation indexes of every supported fragment that lies inside that line. */
function supportFor(a: GroundedAnswer, line: string): GroundedSource[] {
  const L = norm(line);
  const idx = new Set<number>();
  for (const s of a.supports) {
    const t = norm(s.text);
    if (t.length >= 8 && L.includes(t)) s.sourceIdx.forEach((i) => idx.add(i));
  }
  return [...idx].map((i) => a.sources[i]).filter((x) => x && x.uri);
}

function hqCountry(hq: string, quote: string): string | null {
  const parts = hq.split(",").map((p) => p.trim()).filter(Boolean);
  const last = parts[parts.length - 1] ?? "";
  const isUs = /^(united states( of america)?|usa|u\.s\.a?\.?|us)$/i.test(last) || US_ABBR.has(last.toUpperCase()) || US_STATES.includes(last.toLowerCase());
  if (isUs) return "US";
  if (detectHq(quote) === "US") return "US";
  // Another country: it must literally appear in the quote.
  return last && norm(quote).includes(norm(last)) ? last : null;
}

/** The quote must state the number next to a headcount word (employees, staff, people, ...). */
function employeesIn(quote: string, n: number): boolean {
  if (parseEmployees(quote) === n) return true;
  const digits = quote.replace(/,/g, "");
  return new RegExp(`\b${n}\b`).test(digits) && /(employ|headcount|staff|team members|people|professionals|workforce)/i.test(quote);
}

/** Pure verification of a grounded answer (exported for tests). */
export function verifyGrounded(a: GroundedAnswer): GroundedFirmo {
  const out: GroundedFirmo = { searched: true, sources: a.sources };
  if (!a.sources.length) { out.note = "Google Search returned no sources"; return out; }

  const emp = lineMatch(a.text, "EMPLOYEES");
  if (emp) {
    const n = Math.round(Number(emp.value.replace(/[^\d.]/g, "")));
    const src = supportFor(a, emp.line);
    if (n > 0 && employeesIn(emp.quote, n) && src.length) out.employee_count = { value: n, quote: emp.quote, sources: src };
  }
  const rev = lineMatch(a.text, "REVENUE_USD_MILLIONS");
  if (rev) {
    const v = Number(rev.value.replace(/[^\d.]/g, ""));
    const fromQuote = parseRevenueM(rev.quote);
    const src = supportFor(a, rev.line);
    if (v > 0 && fromQuote != null && Math.abs(fromQuote - v) / v <= 0.02 && src.length) out.revenue_usd_m = { value: v, quote: rev.quote, sources: src };
  }
  const hq = lineMatch(a.text, "HQ");
  if (hq) {
    const country = hqCountry(hq.value, hq.quote);
    const src = supportFor(a, hq.line);
    if (country && src.length && hq.quote.length >= 8) out.hq_country = { value: country, quote: hq.quote, sources: src };
  }
  if (!out.employee_count && !out.revenue_usd_m && !out.hq_country) out.note = "Search found no verifiable figures";
  return out;
}

export async function groundedFirmographics(companyName: string, domain: string): Promise<GroundedFirmo> {
  const answer = await geminiGrounded({
    system: PROMPT_SYSTEM,
    prompt: `"${companyName}" (${domain}) headquarters employee count revenue`,
  });
  return verifyGrounded(answer);
}

/** Text saved as a snapshot so later analyses can quote it (and so the same company is never searched twice). */
export function groundedSnapshotText(g: GroundedFirmo): string {
  const srcs = [...new Set(g.sources.map((s) => s.title).filter(Boolean))].slice(0, 6).join(", ");
  const lines = [`Google Search grounding (sources: ${srcs || "none"})`];
  if (g.hq_country) lines.push(`HQ: ${g.hq_country.value}. ${g.hq_country.quote}`);
  if (g.employee_count) lines.push(`Employees: ${g.employee_count.value}. ${g.employee_count.quote}`);
  if (g.revenue_usd_m) lines.push(`Revenue: $${g.revenue_usd_m.value}M. ${g.revenue_usd_m.quote}`);
  if (lines.length === 1) lines.push(g.note ?? "Nothing verifiable found.");
  return lines.join("\n");
}
