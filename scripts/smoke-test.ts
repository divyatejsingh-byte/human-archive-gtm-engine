// Zero-credit smoke test:  npx tsx scripts/smoke-test.ts
//
// Runs against a THROWAWAY SQLite database (prisma/smoke-test.db, deleted afterwards): your real data is never touched.
// Spends no Serper or Hunter credits:
//   - SERPER_API_KEY is blanked, so scraping uses the free Google News RSS feed
//   - Hunter runs in test mode (HUNTER_TEST_MODE=true, key "test-api-key"): zero credits, mock contacts
// It does call Gemini (needs GEMINI_API_KEY in .env), including Google Search grounding.
//
// Checks:
//   1. a stable public company site (SMOKE_DOMAIN below) is re-scraped: company_name is its brand and HQ + headcount are filled and cited
//   2. the whole-market whitespace synthesis over the 10 competitors completes cleanly
//   3. Hunter contact lookup runs in test mode and burns no live credits
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.join(__dirname, "..");
const DB_FILE = path.join(root, "prisma", "smoke-test.db");
// The site used to exercise the scraper. It must be a large, stable public site that answers ordinary browser requests with 200
// (the previous target, withum.com, started returning 403 to automated requests). Change both lines together if this ever stops working.
const SMOKE_DOMAIN = "hubspot.com";
const SMOKE_BRAND = "HubSpot";

// ---- environment (before any lib import, because lib/db creates the Prisma client on import) ----
function loadDotEnv() {
  try {
    for (const line of fs.readFileSync(path.join(root, ".env"), "utf8").split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  } catch { /* no .env: rely on the shell environment */ }
}
loadDotEnv();
process.env.DATABASE_URL = "file:./smoke-test.db";
process.env.SERPER_API_KEY = ""; // zero Serper credits
process.env.VERCEL = ""; // behave like a normal server

const results: { name: string; ok: boolean; detail: string }[] = [];
function check(name: string, ok: boolean, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  " + detail : ""}`);
}

async function main() {
  const schema = fs.readFileSync(path.join(root, "prisma", "schema.prisma"), "utf8");
  if (!/provider\s*=\s*"sqlite"/.test(schema)) throw new Error('prisma/schema.prisma is set to Postgres. Run "node scripts/prisma-provider.js && npx prisma generate" with DATABASE_URL=file:./dev.db first.');
  if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is missing (.env). The smoke test exercises Gemini.");

  for (const f of [DB_FILE, DB_FILE + "-journal"]) if (fs.existsSync(f)) fs.unlinkSync(f);
  execSync("npx prisma db push --skip-generate", { cwd: root, stdio: "ignore", env: process.env });
  console.log("Throwaway database ready (prisma/smoke-test.db). No Serper credits will be used; Hunter runs in test mode.\n");

  const { db, parseJSON } = await import("../lib/db");
  const { scrapeDomain } = await import("../lib/scraper");
  const { analyzeCompany } = await import("../lib/analyze");
  const { ensureCompetitorSeed, synthesizeWhitespace } = await import("../lib/competitors");
  const { enrichCompany, hunterMode } = await import("../lib/hunter");
  const { creditsToday } = await import("../lib/credits");
  type Facts = import("../lib/types").Facts;

  // ---- 1. a public company site: brand name + grounded HQ / headcount ----
  console.log(`1. Re-scraping ${SMOKE_DOMAIN} and analyzing it with Gemini (+ Google Search grounding)`);
  process.env.REAL_DATA_ONLY = "true"; // strict: figures must be cited
  const scraped = await scrapeDomain(SMOKE_DOMAIN, { force: true, delayMs: [300, 800] });
  check(`scrape reached ${SMOKE_DOMAIN}`, scraped.ok && !!scraped.companyId, `${scraped.pages} pages`);
  if (!scraped.companyId) throw new Error("Scrape failed; cannot continue");
  const stored = await db.company.findUniqueOrThrow({ where: { id: scraped.companyId } });
  check(`scraper name is "${SMOKE_BRAND}"`, stored.name === SMOKE_BRAND, `scraped name = "${stored.name}"`);

  await analyzeCompany(scraped.companyId);
  const c = await db.company.findUniqueOrThrow({ where: { id: scraped.companyId } });
  const facts = parseJSON<Facts | null>(c.facts, null);
  check(`company_name = "${SMOKE_BRAND}" after analysis`, c.name === SMOKE_BRAND, `name = "${c.name}"`);
  const g = facts?.grounding ?? {};
  const via = (k: "hq_country" | "employee_count") => (g[k] ? `Google-grounded (${[...new Set(g[k]!.sources.map((s) => s.title))].slice(0, 3).join(", ") || "sources cited"})` : "stated on the website");
  check("HQ filled", !!c.hqCountry, c.hqCountry ? `${c.hqCountry}, ${via("hq_country")}` : "still unknown");
  check("headcount filled", c.employeeCount != null, c.employeeCount != null ? `${c.employeeCount.toLocaleString("en-US")} employees, ${via("employee_count")}` : "still unknown");
  const groundedAny = Object.values(g).length > 0;
  check("at least one figure came with Google sources", groundedAny, groundedAny ? "" : "the website stated everything, or Google returned nothing verifiable");
  if (c.revenueUsdM != null) console.log(`   (revenue: $${c.revenueUsdM}M, basis ${c.revenueBasis}${g.revenue ? ", Google-grounded" : ""})`);

  // ---- 2. whole-market whitespace synthesis over the 10 competitors ----
  console.log("\n2. Whole-market whitespace synthesis over the competitors");
  process.env.REAL_DATA_ONLY = "false"; // throwaway DB: use the 10 starter profiles so there is something to synthesize
  await ensureCompetitorSeed();
  const n = await db.competitor.count();
  check("10 competitors are tracked", n === 10, `${n} found`);
  let synth: { source: string; skipped?: string } | null = null;
  try { synth = await synthesizeWhitespace(); } catch (e) { check("whitespace synthesis ran", false, (e as Error).message); }
  if (synth) {
    const w = await db.marketWhitespace.findUnique({ where: { id: "singleton" } });
    const lists = w ? [w.underservedSegments, w.unmetProductGaps, w.pricingModelGaps, w.recommendedGtmWedges].map((s) => parseJSON<unknown[]>(s, []).length) : [];
    check("synthesis completed with Gemini", synth.source === "gemini" && !synth.skipped, synth.skipped ?? `source = ${synth.source}`);
    check("synthesis produced content", !!w?.summary && lists.every((x) => x > 0), `items per list: ${lists.join("/")}`);
  }

  // ---- 3. Hunter in test mode (zero credits) ----
  console.log("\n3. Hunter contact lookup in test mode");
  process.env.HUNTER_API_KEY = "test-api-key";
  process.env.HUNTER_TEST_MODE = "true";
  check("Hunter is in test mode", hunterMode() === "test", `mode = ${hunterMode()}`);
  // Throwaway DB only: vouch for the lead and give it a named leader so the lookup has someone to find.
  await db.company.update({
    where: { id: scraped.companyId },
    data: { shortlistStatus: "shortlisted", manuallyQualified: true, leadership: JSON.stringify([{ name: "Jane Sample", title: "Chief Financial Officer" }]) },
  });
  const enr = await enrichCompany(scraped.companyId, { force: true });
  const credits = await creditsToday();
  // Hunter's test key is accepted but returns no real people, so "ran cleanly" (no error, not skipped) is the check, not a contact count.
  check("contact lookup ran cleanly", !enr.skipped && (enr.mode === "test" || enr.mode === "mock"), `${enr.contacts} contact(s), mode ${enr.mode}${enr.notes.length ? ", " + enr.notes.join("; ") : ""}`);
  check("no live Hunter credits spent", credits.credits === 0 && credits.liveCalls === 0, `live credits = ${credits.credits}, test/mock calls = ${credits.mockCalls}`);
  await db.$disconnect();
}

main()
  .catch((e) => { check("script completed without crashing", false, (e as Error).message); })
  .finally(() => {
    for (const f of [DB_FILE, DB_FILE + "-journal"]) try { fs.unlinkSync(f); } catch { /* already gone */ }
    const failed = results.filter((r) => !r.ok);
    console.log(`\n${results.length - failed.length}/${results.length} checks passed${failed.length ? `. FAILED: ${failed.map((f) => f.name).join("; ")}` : ""}`);
    process.exit(failed.length ? 1 : 0);
  });
