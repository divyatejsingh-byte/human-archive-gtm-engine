/**
 * Checks each demo firm's headquarters against pages on the firm's OWN website.
 *   npx tsx scripts/verify-hq.ts          (prints findings; writes nothing)
 *   npx tsx scripts/verify-hq.ts --write  (adds hq_evidence {quote, url} where confirmed and clears hq_city/hq_state where not)
 * Evidence = a sentence on the firm's own page that mentions BOTH the city and a headquarters word (headquarter, head office, main office,
 * principal office), or the firm's own footer address line naming the city with a "headquarters" label. Anything else stays unverified.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import * as cheerio from "cheerio";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const file = path.resolve(__dirname, "../lib/demo/legal-firms.json");
const firms = JSON.parse(readFileSync(file, "utf8")) as { name: string; domain: string; hq_city: string | null; hq_state: string | null; hq_evidence?: { quote: string; url: string } | null }[];
const PATHS = ["/", "/about", "/about-us", "/who-we-are", "/the-firm", "/our-firm", "/firm", "/offices", "/locations", "/contact", "/contact-us", "/about/offices", "/why-spencer-fane"];
const HQ = /\b(headquarter(s|ed)?|head office|main office|principal office|corporate office)\b/i;

async function text(url: string): Promise<string | null> {
  try {
    const r = await fetch(url, { headers: { "user-agent": UA }, redirect: "follow", signal: AbortSignal.timeout(20000) });
    if (!r.ok) return null;
    const $ = cheerio.load(await r.text());
    $("script,style,noscript").remove();
    return $("body").text().replace(/\s+/g, " ");
  } catch { return null; }
}

async function main() {
  const write = process.argv.includes("--write");
  for (const f of firms) {
    if (!f.hq_city) { console.log(`- ${f.name}: no HQ claimed (shown as the website address)`); continue; }
    let found: { quote: string; url: string } | null = null;
    let blocked = 0;
    for (const p of PATHS) {
      const url = `https://www.${f.domain}${p}`;
      const t = await text(url);
      if (t === null) { blocked++; continue; }
      for (const s of t.split(/(?<=[.!?])\s+|\s{2,}/)) {
        if (HQ.test(s) && s.toLowerCase().includes(f.hq_city.toLowerCase()) && s.length < 260) { found = { quote: s.trim(), url }; break; }
      }
      if (found) break;
    }
    console.log(`${found ? "CONFIRMED " : "unverified"} ${f.name}: ${f.hq_city}, ${f.hq_state}${found ? `\n     "${found.quote}"\n     ${found.url}` : blocked === PATHS.length ? " (site blocks plain requests)" : ""}`);
    if (write) { if (found) f.hq_evidence = found; else { f.hq_city = null; f.hq_state = null; f.hq_evidence = null; } }
  }
  if (write) writeFileSync(file, JSON.stringify(firms, null, 2) + "\n");
}
main().catch((e) => { console.error(e); process.exit(1); });
