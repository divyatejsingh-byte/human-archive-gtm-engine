/**
 * Verifies each demo firm's office cities (and their states) against pages on the firm's OWN website.
 *   npx tsx scripts/verify-offices.ts            (prints coverage, writes nothing)
 *   npx tsx scripts/verify-offices.ts --write    (writes lib/demo/legal-office-places.json)
 * An office counts only if its city is found in the text of a page of the firm's own site AND its state is known:
 *   - the page shows "City, ST" or "City, State", or
 *   - the city name is unambiguous in the US (a short, fixed list below, e.g. Nashville is only Tennessee).
 * Pages that block plain HTTP clients can be added through scripts/browser-office-pages.json (text captured from a real browser).
 * Anything that cannot be confirmed is left out, never guessed.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import * as cheerio from "cheerio";
import { STATE_NAMES } from "../lib/us-market-sizing";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const NAME_TO_CODE = Object.fromEntries(Object.entries(STATE_NAMES).map(([c, n]) => [n.toLowerCase(), c]));
/** Cities that name only one well-known US city (so the state needs no further proof). */
const UNAMBIGUOUS: Record<string, string> = {
  atlanta: "GA", austin: "TX", baltimore: "MD", "baton rouge": "LA", boston: "MA", charlotte: "NC", chicago: "IL", cincinnati: "OH", cleveland: "OH", dallas: "TX", denver: "CO", detroit: "MI", houston: "TX", indianapolis: "IN", irvine: "CA", jacksonville: "FL", knoxville: "TN", "las vegas": "NV", lexington: "KY", "los angeles": "CA", louisville: "KY", memphis: "TN", miami: "FL", milwaukee: "WI", minneapolis: "MN", nashville: "TN", "new orleans": "LA", "new york": "NY", "oklahoma city": "OK", omaha: "NE", orlando: "FL", philadelphia: "PA", phoenix: "AZ", pittsburgh: "PA", raleigh: "NC", richmond: "VA", sacramento: "CA", "salt lake city": "UT", "san antonio": "TX", "san diego": "CA", "san francisco": "CA", seattle: "WA", "st. louis": "MO", "saint louis": "MO", tampa: "FL", tulsa: "OK", "washington, d.c.": "DC", "washington dc": "DC", "washington, dc": "DC", "fort worth": "TX", "fort lauderdale": "FL", "little rock": "AR", "oklahoma": "OK", "palm beach": "FL", "salt lake": "UT", "des moines": "IA", "grand rapids": "MI", "ann arbor": "MI", "madison": "WI", "chattanooga": "TN", "jackson": "MS", "birmingham": "AL", "huntsville": "AL", "mobile": "AL", "kansas city": "MO",
};
// Names that look unambiguous but exist in several states: they must come with a state on the page.
for (const n of ["madison", "jackson", "mobile", "oklahoma", "lexington", "richmond", "birmingham", "kansas city"]) delete UNAMBIGUOUS[n];

const firmsFile = path.resolve(__dirname, "../lib/demo/legal-firms.json");
const browserFile = path.resolve(__dirname, "browser-office-pages.json");
const outFile = path.resolve(__dirname, "../lib/demo/legal-office-places.json");
const firms = JSON.parse(readFileSync(firmsFile, "utf8")) as { name: string; domain: string; offices?: { cities?: string[]; url?: string } | null }[];
const browserPages: Record<string, { url: string; text: string }[]> = existsSync(browserFile) ? JSON.parse(readFileSync(browserFile, "utf8")) : {};

const norm = (s: string) => s.replace(/\s+/g, " ").trim();
async function pageText(url: string): Promise<string | null> {
  try {
    const r = await fetch(url, { headers: { "user-agent": UA }, redirect: "follow", signal: AbortSignal.timeout(20000) });
    if (!r.ok) return null;
    const $ = cheerio.load(await r.text());
    $("script,style,noscript").remove();
    return norm($("body").text());
  } catch { return null; }
}
const cleanCity = (c: string) => c.replace(/\s*\([^)]*\)\s*/g, "").replace(/,?\s*(Pennsylvania|Ohio|Texas|[A-Z]{2})$/i, (m) => m).trim();

function find(text: string, rawCity: string): { state: string; snippet: string } | null {
  const city = rawCity.replace(/\s*\([^)]*\)\s*/g, "").replace(/,\s*[A-Za-z. ]+$/, (m) => (/^,\s*(D\.?C\.?)$/i.test(m) ? m : "")).trim();
  const explicit = rawCity.match(/,\s*([A-Z]{2})$/)?.[1];
  const c = city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // "City, ST" needs a comma and capital letters (so "Denver in..." is never read as Indiana); "City, Ohio" needs a comma too, so a run of city names ("Tampa Tulsa Washington") is never read as city plus state.
  const codeRe = new RegExp(c + "\\s*,\\s*(" + Object.keys(STATE_NAMES).join("|") + "|D\\.C\\.)\\b");
  const nameRe = new RegExp(c + "\\s*,\\s*(" + Object.values(STATE_NAMES).join("|") + ")\\b", "i");
  const mc = text.match(codeRe), mn = text.match(nameRe);
  const m = mc ?? mn;
  if (m) {
    const raw = m[1];
    const code = mc ? raw.replace(/\./g, "") : NAME_TO_CODE[raw.toLowerCase()] ?? "";
    if (code) return { state: code, snippet: text.slice(Math.max(0, m.index! - 20), m.index! + m[0].length + 20) };
  }
  const lower = city.toLowerCase();
  const i = text.toLowerCase().indexOf(lower);
  if (i >= 0 && (UNAMBIGUOUS[lower] || (explicit && explicit.length === 2))) return { state: UNAMBIGUOUS[lower] ?? explicit!, snippet: text.slice(Math.max(0, i - 20), i + lower.length + 20) };
  return null;
}

async function main() {
  const write = process.argv.includes("--write");
  const out: Record<string, { city: string; state: string; url: string; evidence: string }[]> = {};
  for (const f of firms) {
    const cities = [...new Set((f.offices?.cities ?? []).map((c) => c.trim()).filter(Boolean))];
    const base = f.domain;
    const urls = [...new Set([f.offices?.url, `https://www.${base}/offices`, `https://www.${base}/locations`, `https://www.${base}/offices/`, `https://www.${base}/locations/`, `https://www.${base}/about/locations`, `https://www.${base}/contact`, `https://www.${base}/about-us`, `https://${base}/locations/`, `https://www.${base}/en/offices`].filter(Boolean) as string[])];
    const pages: { url: string; text: string }[] = [];
    for (const u of urls) { const t = await pageText(u); if (t && t.length > 300) pages.push({ url: u, text: t }); }
    for (const p of browserPages[base] ?? []) pages.push({ url: p.url, text: norm(p.text) });
    const found: (typeof out)[string] = [];
    for (const c of cities) {
      for (const p of pages) { const hit = find(p.text, c); if (hit) { found.push({ city: c.replace(/\s*\([^)]*\)\s*/g, "").replace(/,\s*[A-Z]{2}$/, "").trim(), state: hit.state, url: p.url, evidence: hit.snippet }); break; } }
    }
    out[base] = found;
    console.log(`${f.name.slice(0, 32).padEnd(33)} ${found.length}/${cities.length} cities confirmed on ${pages.length} page(s) | states: ${[...new Set(found.map((x) => x.state))].join(",") || "-"}`);
  }
  if (write) { writeFileSync(outFile, JSON.stringify(out, null, 2) + "\n"); console.log("written", outFile); }
}
main().catch((e) => { console.error(e); process.exit(1); });
void cleanCity;
