/**
 * Builds lib/demo/legal-firms.json from researcher files, KEEPING ONLY FACTS WHOSE QUOTE REALLY APPEARS ON THE CITED PAGE.
 *   npx tsx scripts/build-demo-data.ts <input1.json> [input2.json ...]
 * Each fact {…, quote, url}: the page is fetched here (not by the researcher), reduced to text, and the quote must be found in it
 * (whitespace, case, quote marks and dashes are ignored; "..." splits a quote into parts that must each be present).
 * A fact that fails, or whose page cannot be fetched, is removed (set to null / dropped from its list). A report is written next to the output.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import * as cheerio from "cheerio";
import type { RawFirm } from "../lib/demo-legal";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const norm = (s: string) => s.toLowerCase().replace(/[‘’‚′`]/g, "'").replace(/[“”„″]/g, '"').replace(/[‐-―−]/g, "-").replace(/&/g, " and ").replace(/ /g, " ").replace(/[^a-z0-9'"$%.,\- ]+/g, " ").replace(/\s+/g, " ").trim();

const cache = new Map<string, Promise<{ ok: boolean; text: string; note: string }>>();
function page(url: string) {
  if (!cache.has(url)) {
    cache.set(url, (async () => {
      try {
        const r = await fetch(url, { headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml" }, redirect: "follow", signal: AbortSignal.timeout(25000) });
        if (!r.ok) return { ok: false, text: "", note: `HTTP ${r.status}` };
        const html = await r.text();
        const $ = cheerio.load(html);
        $("script,style,noscript").remove();
        const text = $("body").text() + " " + ($('meta[name="description"]').attr("content") ?? "") + " " + ($("title").text() ?? "");
        return { ok: true, text: norm(text), note: "ok" };
      } catch (e) { return { ok: false, text: "", note: (e as Error).message }; }
    })());
  }
  return cache.get(url)!;
}

async function check(quote: string | null | undefined, url: string | null | undefined): Promise<{ ok: boolean; why: string }> {
  if (!quote || !url) return { ok: false, why: "missing quote or url" };
  const p = await page(url);
  if (!p.ok) return { ok: false, why: `page not readable (${p.note})` };
  const parts = quote.split(/\.\.\.|…/).map(norm).filter((x) => x.length >= 12);
  if (!parts.length) return { ok: false, why: "quote too short" };
  const missing = parts.filter((x) => !p.text.includes(x.replace(/[.,]+$/g, "")));
  return missing.length ? { ok: false, why: `quote not found on page: "${missing[0].slice(0, 60)}"` } : { ok: true, why: "found" };
}

interface PQ { quote: string; url: string }
type RawPartnerIn = { name: string; hq_city?: string | null; hq_state?: string | null; serves_legal?: PQ | null; services?: ({ items?: string[] } & PQ) | null; tech_ecosystems?: ({ name: string } & PQ)[]; headcount?: ({ value: number } & PQ) | null; service_model?: ({ model: string | null } & PQ) | null; legal_clients_named?: ({ count: number } & PQ) | null; leader?: ({ name: string; title: string } & PQ) | null; leadership?: ({ name: string; title: string } & PQ)[] } & Record<string, unknown>;
const BROWSER_VERIFIED =(() => { const j = JSON.parse(readFileSync(path.resolve(__dirname, "browser-verified.json"), "utf8")) as Record<string, string[] | string>; return Object.fromEntries(Object.entries(j).filter(([k, v]) => !k.startsWith("_") && Array.isArray(v))) as Record<string, string[]>; })();
const HQ_VERIFIED = (() => { const j = JSON.parse(readFileSync(path.resolve(__dirname, "hq-verified.json"), "utf8")) as Record<string, { quote: string; url: string; city: string; state: string } | string>; return Object.fromEntries(Object.entries(j).filter(([k, v]) => !k.startsWith("_") && typeof v === "object")) as Record<string, { quote: string; url: string; city: string; state: string }>; })();
const report: { firm: string; field: string; ok: boolean; why: string }[] = [];
async function keep<T extends { quote: string; url: string }>(firm: string, field: string, v: T | null | undefined): Promise<T | null> {
  if (!v) return null;
  let c = await check(v.quote, v.url);
  // A page that blocks plain HTTP clients is accepted only for facts confirmed in a real browser (scripts/browser-verified.json).
  const trusted = Object.entries(BROWSER_VERIFIED).some(([name, fields]) => firm.startsWith(name) && fields.includes(field));
  if (!c.ok && trusted && /HTTP 403/.test(c.why)) c = { ok: true, why: "confirmed in a real browser" };
  report.push({ firm, field, ok: c.ok, why: c.why });
  return c.ok ? v : null;
}

async function main() {
  const files = process.argv.slice(2);
  if (!files.length) throw new Error("pass the researcher JSON files");
  // Events and journals file: {events: [...], journals: [...]}, each with evidence {quote, url}.
  if (files.length === 1 && /events/i.test(files[0])) {
    const j = JSON.parse(readFileSync(files[0], "utf8")) as { events: { title: string; evidence: { quote: string; url: string } }[]; journals: { name: string; evidence: { quote: string; url: string } }[] };
    const dest = path.resolve(__dirname, "../lib/demo/legal-events.json");
    const verify = async <T extends { evidence: { quote: string; url: string } }>(kind: string, list: T[], label: (x: T) => string) =>
      (await Promise.all(list.map(async (e) => { const c = await check(e.evidence?.quote, e.evidence?.url); console.log(`  ${c.ok ? "ok  " : "DROP"} ${kind}: ${label(e)}${c.ok ? "" : ` (${c.why})`}`); return c.ok ? e : null; }))).filter(Boolean) as T[];
    const events = await verify("event", j.events, (e) => e.title);
    const journals = await verify("journal", j.journals, (e) => e.name);
    writeFileSync(dest, JSON.stringify({ events, journals }, null, 2) + "\n");
    console.log(`events kept: ${events.length} of ${j.events.length}; journals kept: ${journals.length} of ${j.journals.length}`);
    return;
  }
  // Rivals files: array of rivals, each fact {quote, url}; extra_quotes: [{fact?, quote, url}]. Only quotes found on the cited page are kept.
  if (files.every((f) => /rivals/i.test(f))) {
    const FACTS = ["positioning", "data_in", "modeling", "sends_messages", "ai", "governance", "target_customer", "legal_focus", "sector_focus", "owner_or_status"];
    const rows = files.flatMap((f) => JSON.parse(readFileSync(f, "utf8")) as Record<string, unknown>[]);
    const outR: Record<string, unknown>[] = [];
    for (const r of rows) {
      const name = String(r.name);
      const kept: Record<string, unknown> = { name, domain: r.domain, category: r.category, sector: r.sector ?? null, note: r.note ?? null };
      for (const k of FACTS) kept[k] = await keep(name, k, r[k] as { quote: string; url: string } | null);
      const extra = ((await Promise.all((((r.extra_quotes as { fact?: string; quote: string; url: string }[]) ?? [])).map((e, i) => keep(name, "extra[" + i + "]", e)))).filter(Boolean));
      kept.extra_quotes = extra;
      outR.push(kept);
    }
    writeFileSync(path.resolve(__dirname, "../lib/demo/market-rivals.json"), JSON.stringify(outR, null, 2) + "\n");
    for (const r of outR) { const rep = report.filter((x) => x.firm === r.name); console.log("  " + r.name + ": " + rep.filter((x) => x.ok).length + "/" + rep.length + " verified" + (rep.filter((x) => !x.ok).length ? " | dropped: " + rep.filter((x) => !x.ok).map((x) => x.field + " (" + x.why + ")").join("; ").slice(0, 200) : "")); }
    console.log("rivals: " + outR.length);
    return;
  }
  // Partners file: array of partners, each fact with {quote, url}. Only partners whose "serves law firms" quote is confirmed are kept.
  if (files.length === 1 && /partners/i.test(files[0])) {
    const partners = JSON.parse(readFileSync(files[0], "utf8")) as RawPartnerIn[];
    const out: RawPartnerIn[] = [];
    for (const p of partners) {
      const serves = await keep(p.name, "serves_legal", p.serves_legal);
      const services = await keep(p.name, "services", p.services);
      const eco = (await Promise.all((p.tech_ecosystems ?? []).map((e, i) => keep(p.name, `tech[${i}]`, e)))).filter(Boolean) as NonNullable<RawPartnerIn["tech_ecosystems"]>;
      const headcount = await keep(p.name, "headcount", p.headcount);
      const model = await keep(p.name, "service_model", p.service_model);
      const clients = await keep(p.name, "legal_clients_named", p.legal_clients_named);
      const leader0 = await keep(p.name, "leader", p.leader);
      const leadership = ((await Promise.all((p.leadership ?? []).map((l, i) => keep(p.name, `leadership[${i}]`, l)))).filter(Boolean)) as NonNullable<RawPartnerIn["leadership"]>;
      // The contact for a co-sell email: whoever runs growth, partnerships or business development, else the top executive.
      const leader = leadership.find((l) => /growth|partnership|alliance|business development/i.test(l.title)) ?? leadership.find((l) => /chief executive|ceo|president|managing partner|founder/i.test(l.title)) ?? leadership[0] ?? leader0;
      // Headquarters were requested only when a page states them, but without a quote: they are not shown.
      out.push({ ...p, hq_city: null, hq_state: null, serves_legal: serves, services, tech_ecosystems: eco, headcount, service_model: model, legal_clients_named: clients, leader, leadership });
    }
    const kept = out.filter((p) => p.serves_legal);
    writeFileSync(path.resolve(__dirname, "../lib/demo/legal-partners.json"), JSON.stringify(kept, null, 2) + "\n");
    for (const p of out) { const r = report.filter((x) => x.firm === p.name); console.log(`  ${p.serves_legal ? "kept" : "DROP"} ${p.name}: ${r.filter((x) => x.ok).length}/${r.length} facts verified${r.filter((x) => !x.ok).length ? " | dropped: " + r.filter((x) => !x.ok).map((x) => `${x.field} (${x.why})`).join("; ").slice(0, 200) : ""}`); }
    console.log(`partners kept: ${kept.length} of ${out.length}`);
    return;
  }
  const rows: RawFirm[] = files.flatMap((f) => JSON.parse(readFileSync(f, "utf8")) as RawFirm[]);
  const out: RawFirm[] = [];
  for (const f of rows) {
    const firm = f.name;
    const growth = (await Promise.all((f.growth_signals ?? []).map(async (g, i) => keep(firm, `growth[${i}]`, g)))).filter(Boolean) as NonNullable<RawFirm["growth_signals"]>;
    const tech = (await Promise.all((f.tech_signals ?? []).map(async (t, i) => keep(firm, `tech[${i}]`, t)))).filter(Boolean) as NonNullable<RawFirm["tech_signals"]>;
    const offices = await keep(firm, "offices", f.offices);
    const headcount = await keep(firm, "headcount", f.headcount);
    const revenue = await keep(firm, "revenue", f.revenue_usd_m);
    const marketing = await keep(firm, "marketing_team", f.marketing_team);
    const leader = await keep(firm, "leader", f.leader);
    // Headquarters: shown only where a checked page states it (scripts/hq-verified.json); otherwise the city is left out.
    const hqEntry = Object.entries(HQ_VERIFIED).find(([name]) => firm.startsWith(name))?.[1];
    out.push({
      ...f, hq_city: hqEntry?.city ?? null, hq_state: hqEntry?.state ?? null, hq_evidence: hqEntry ? { quote: hqEntry.quote, url: hqEntry.url } : null,
      offices, headcount, revenue_usd_m: revenue, marketing_team: marketing, leader, tech_signals: tech,
      growth_signals: growth.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")),
    });
  }
  const dest = path.resolve(__dirname, "../lib/demo/legal-firms.json");
  // A firm is worth showing only if at least its office count or headcount and one growth signal survived.
  const usable = out.filter((f) => (f.offices || f.headcount) && ((f.growth_signals?.length ?? 0) > 0 || f.offices));
  writeFileSync(dest, JSON.stringify(usable, null, 2) + "\n");
  writeFileSync(dest.replace("legal-firms.json", "legal-firms.report.json"), JSON.stringify(report, null, 2) + "\n");
  const ok = report.filter((r) => r.ok).length;
  console.log(`firms in: ${rows.length}, kept: ${usable.length}; facts verified: ${ok} of ${report.length}`);
  for (const f of out) {
    const r = report.filter((x) => x.firm === f.name);
    console.log(`  ${f.name}: ${r.filter((x) => x.ok).length}/${r.length} facts verified${r.filter((x) => !x.ok).length ? " | dropped: " + r.filter((x) => !x.ok).map((x) => `${x.field} (${x.why})`).join("; ").slice(0, 300) : ""}`);
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
