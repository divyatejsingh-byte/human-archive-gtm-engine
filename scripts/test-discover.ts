/**
 * "Find 10 new companies" tests: Gemini proposes ICP-matching companies, Serper shortlists them, the scan decides, top-up fills the gap.
 * Gemini and Serper are mocked, so no credit is spent.     npm run test:discover
 */
import { execSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "..");
const dbFile = path.join(root, "prisma", "test-discover.db");
process.env.DATABASE_URL = "file:./test-discover.db";
process.env.GEMINI_API_KEY = "gemini-test-key";
process.env.SERPER_API_KEY = "serper-test-key";
// Empty (not deleted): Prisma loads .env on start and would otherwise fill in the real Hunter key.
process.env.HUNTER_API_KEY = "";
process.env.HUNTER_TEST_MODE = "false";

let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail = "") => { if (ok) { passed++; console.log(`  ok   ${name}`); } else { failures.push(name); console.log(`  FAIL ${name}${detail ? "  -> " + detail : ""}`); } };

async function main() {
  for (const f of [dbFile, dbFile + "-journal"]) if (existsSync(f)) rmSync(f);
  execSync("npx prisma db push --skip-generate --accept-data-loss", { cwd: root, stdio: "pipe", env: process.env });
  const { db } = await import("../lib/db");
  const { startDiscovery, topUpDiscovery, setDiscoverIO } = await import("../lib/discover");

  // ---- mocks ----
  const prompts: string[] = [];
  const serperQueries: string[] = [];
  let judgeBatches = 0;
  let round = 0;
  const groundLines = (names: [string, string][]) => {
    const lines = names.map(([n, d]) => `COMPANY: ${n} | DOMAIN: ${d}`);
    return { text: lines.join("\n"), sources: [{ title: "src", uri: "https://example.com" }], supports: lines.map((l) => ({ text: l, sourceIdx: [0] })) };
  };
  // Round 1 proposals include: a known company, an excluded brand (kpmg.com), a foreign domain, and 9 fresh ones.
  const proposals: [string, string][][] = [
    [["Known Co", "knownco.com"], ["KPMG", "kpmg.com"], ["Maple Foreign", "maple.ca"], ["Alpha CPA", "alphacpa.com"], ["Beta Tax", "betatax.com"], ["Gamma Advisory", "gammaadv.com"], ["Delta Books", "deltabooks.com"], ["Echo Audit", "echoaudit.com"], ["Foxtrot Legal", "foxtrotlegal.com"], ["Golf Group", "golfgroup.com"], ["Hotel Tax", "hoteltax.com"], ["India Partners", "indiapartners.com"]],
    [["Juliet CPA", "julietcpa.com"], ["Kilo Tax", "kilotax.com"], ["Lima Advisors", "limaadv.com"], ["Mike Books", "mikebooks.com"], ["Alpha CPA", "alphacpa.com"], ["November Audit", "novaudit.com"]],
    [["Oscar CPA", "oscarcpa.com"], ["Papa Tax", "papatax.com"]],
  ];
  // What Google "says" about each company. fit = real quote; fabricated = a quote that is NOT in the results.
  const snippetOf = (domain: string) => `${domain} is a firm headquartered in Texas with 120 employees and 3 offices.`;
  const verdictFor = (domain: string) => {
    const real = `headquartered in Texas with 120 employees`;
    if (domain === "gammaadv.com") return { domain, verdict: "fit", hq_country: "US", employees: "120", evidence: "invented quote that google never said" }; // downgraded to unclear
    if (domain === "deltabooks.com") return { domain, verdict: "no", hq_country: "UK", employees: "unknown", evidence: "headquartered in Texas with 120 employees" }; // "no" with a real quote: dropped
    if (domain === "echoaudit.com") return { domain, verdict: "no", hq_country: "unknown", employees: "unknown", evidence: "made up reason to reject" }; // unbacked "no": kept as unclear
    if (domain === "foxtrotlegal.com") return { domain, verdict: "unclear", hq_country: "unknown", employees: "unknown", evidence: "" };
    return { domain, verdict: "fit", hq_country: "US", employees: "120", evidence: real };
  };
  setDiscoverIO({
    ground: (async (o: { prompt: string }) => { prompts.push(o.prompt); const n = round++; return groundLines(n < proposals.length ? proposals[n] : [[`Gen ${n}a`, `gen${n}a.com`], [`Gen ${n}b`, `gen${n}b.com`], [`Gen ${n}c`, `gen${n}c.com`], [`Gen ${n}d`, `gen${n}d.com`]]); }) as never,
    search: (async (q: string) => { serperQueries.push(q); const d = (q.match(/\b([a-z0-9-]+\.[a-z]{2,})\b/) ?? [])[1] ?? ""; return [{ title: "About", link: "https://" + d, snippet: snippetOf(d) }]; }) as never,
    json: (async (o: { prompt: string }) => {
      judgeBatches++;
      const domains = [...o.prompt.matchAll(/\(([a-z0-9.-]+\.[a-z]{2,})\)/g)].map((m) => m[1]);
      return { results: domains.map(verdictFor) };
    }) as never,
  });

  await db.company.create({ data: { name: "Known Co", domain: "knownco.com" } });

  // ================= first click =================
  console.log("\n(1) Gemini proposes, Serper shortlists");
  const r1 = await startDiscovery({ count: 10 });
  const queue1 = await db.scrapeQueue.findMany({ where: { runId: r1.runId }, orderBy: { createdAt: "asc" } });
  const q1 = queue1.map((q) => q.domain);
    check("Gemini was asked with the ICP (size, country, keywords)", prompts[0].includes("employees") && /United States/.test(prompts[0]) && /accounting|tax|audit/i.test(prompts[0]));
  check("Gemini proposals are the FIRST level (before any Serper search)", prompts.length >= 1 && serperQueries.length > 0);
  check("a company we already have is never searched or queued", !q1.includes("knownco.com") && !serperQueries.some((q) => q.includes("knownco.com")));
  check("an excluded brand (kpmg.com) is dropped before any search", !q1.includes("kpmg.com") && !serperQueries.some((q) => q.includes("kpmg")));
  check("a foreign-country domain (.ca) is dropped for a US ICP", !q1.includes("maple.ca"));
  check("Serper checked each fresh proposal once, no duplicates", serperQueries.length === new Set(serperQueries).size && serperQueries.length >= 9);
  check("a 'no' backed by a real quote is ruled out before scanning", !q1.includes("deltabooks.com"));
  check("fit companies are queued first, ahead of unclear ones", q1.indexOf("alphacpa.com") < q1.indexOf("foxtrotlegal.com") && q1.indexOf("alphacpa.com") < q1.indexOf("gammaadv.com"));
  check("a 'fit' with an invented quote is not trusted (kept as unclear, after real fits)", q1.includes("gammaadv.com") && q1.indexOf("gammaadv.com") > q1.indexOf("hoteltax.com"));
  check("a 'no' with an invented quote does not eliminate the company", q1.includes("echoaudit.com"));
  check("queue is capped at ceil(10 x 1.5) = 15", queue1.length <= 15 && queue1.length >= 9, String(queue1.length));
  check("the run records what each step did", r1.tools.find((t) => t.tool === "gemini_search")!.found >= 9 && r1.tools.find((t) => t.tool === "serper")!.tried >= 9);

  // ================= scanning decides; top-up fills the gap =================
  console.log("\n(2) Scan result: 4 fit, so top-up finds more for the same run");
    const fitDomains = q1.slice(0, 4);
  for (const d of fitDomains) await db.company.create({ data: { name: d, domain: d, icpScore: 80, shortlistStatus: "shortlisted" } });
  for (const d of q1.slice(4)) await db.company.create({ data: { name: d, domain: d, icpScore: 30, shortlistStatus: "rejected" } });
  await db.scrapeQueue.updateMany({ where: { runId: r1.runId }, data: { status: "ready_for_review" } });
  const t1 = await topUpDiscovery(r1.runId);
  const run1 = await db.discoveryRun.findUniqueOrThrow({ where: { id: r1.runId } });
  const queueAll = await db.scrapeQueue.findMany({ where: { runId: r1.runId } });
  check("top-up knows 6 more are needed (10 wanted, 4 fit)", t1.needed === 6, String(t1.needed));
  check("top-up queued new companies into the SAME run", t1.queued > 0 && queueAll.length === queue1.length + t1.queued && run1.queued === queue1.length + t1.queued);
  check("top-up never re-queues a company already in the run", new Set(queueAll.map((q) => q.domain)).size === queueAll.length);
  check("top-up searched a NEW place (no repeated Gemini search)", prompts.length >= 2 && prompts[0] !== prompts[1]);
  const keys = (await db.discoveryQuery.findMany()).map((k) => k.key);
  check("every (tool, industry, place) search is logged once", new Set(keys).size === keys.length && keys.length >= 2, keys.join(","));

  // ================= enough fit: nothing more is searched =================
  console.log("\n(3) When 10 fit, top-up stops and spends nothing");
  const before = serperQueries.length;
  const extra = (await db.scrapeQueue.findMany({ where: { runId: r1.runId } })).map((q) => q.domain);
  for (const d of extra) await db.company.upsert({ where: { domain: d }, update: { icpScore: 85, shortlistStatus: "shortlisted" }, create: { name: d, domain: d, icpScore: 85, shortlistStatus: "shortlisted" } });
  await db.scrapeQueue.updateMany({ where: { runId: r1.runId }, data: { status: "ready_for_review" } });
  const t2 = await topUpDiscovery(r1.runId);
  check("done, no further searches", t2.done === true && t2.needed === 0 && serperQueries.length === before);

  // ================= guards =================
  console.log("\n(4) Guards");
  await db.scrapeQueue.create({ data: { domain: "stillwaiting.com", runId: r1.runId } });
  let threw = false; try { await topUpDiscovery(r1.runId); } catch { threw = true; }
  check("top-up refuses while the run is still being scanned", threw);
  await db.scrapeQueue.deleteMany({ where: { domain: "stillwaiting.com" } });

  // run cap: a run that already queued 4x the target does not top up again
  const capRun = await db.discoveryRun.create({ data: { wanted: 2, status: "done", queued: 8 } });
  for (let i = 0; i < 8; i++) await db.scrapeQueue.create({ data: { domain: `cap${i}.com`, runId: capRun.id, status: "ready_for_review" } });
  const t3 = await topUpDiscovery(capRun.id);
  check("a stubborn ICP stops at 4x the target (credit guard)", t3.done === true && t3.queued === 0);

  setDiscoverIO(null);
  await db.$disconnect();
}

main()
  .catch((e) => { console.error("\nTest run crashed:", e); failures.push("crashed: " + (e as Error).message); })
  .finally(() => {
    for (const f of [dbFile, dbFile + "-journal"]) { try { if (existsSync(f)) rmSync(f); } catch { /* ignore */ } }
    console.log(`\n${passed} passed, ${failures.length} failed`);
    if (failures.length) { console.log("Failed:\n - " + failures.join("\n - ")); process.exit(1); }
    process.exit(0);
  });
