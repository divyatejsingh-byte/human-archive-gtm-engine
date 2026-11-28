/**
 * Demo Mode isolation tests.   npm run test:demo
 *  - static checks: the Live Workspace never imports demo data; the Demo Mode files never call the network or the database
 *  - logic checks: conversational ICP filtering, local rewrite, demo narrative
 * (The runtime proof, zero requests to /api while using every Demo step, is done in a browser and logged in the release notes.)
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { applyDemoIcp, EMPTY_FILTERS, hasFilters, parseDemoIcp } from "../lib/demo-icp";
import { demoRewrite } from "../lib/demo-rewrite";
import { buildDemoCompanies } from "../lib/demo-legal";
import { buildDemoNarrative } from "../lib/demo-market";
import { buildDemoPartners } from "../lib/demo-partners";

const root = path.resolve(__dirname, "..");
const read = (f: string) => readFileSync(path.join(root, f), "utf8");
let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail = "") => { if (ok) { passed++; console.log(`  ok   ${name}`); } else { failures.push(name); console.log(`  FAIL ${name}${detail ? "  -> " + detail : ""}`); } };

console.log("\n(1) Live Workspace never touches demo data");
{
  const live = read("app/LiveWorkspace.tsx");
  check("does not import demo data or demo logic", !/demo-legal|demo-partners|demo-icp|demo-market|demo-rewrite|lib\/demo\/|DemoWorkspace|buildDemo/.test(live));
  check("always provides demo=false to the steps it renders", /demo: false/.test(live) && !/demo: true/.test(live) && !/demo=\{true\}|\bdemo\b(?!:)\s*\/>/.test(live.replace(/demo: false|demo=\{false\}/g, "")));
  const api = (dir: string): string[] => readdirSync(path.join(root, dir)).flatMap((n) => { const p = `${dir}/${n}`; return statSync(path.join(root, p)).isDirectory() ? api(p) : [p]; });
  const hits = api("app/api").filter((f) => /demo/i.test(read(f)) && !/discover|events/.test(f));
  check("no API route imports demo data", hits.length === 0, hits.join(", "));
  const apiAny = api("app/api").filter((f) => /lib\/demo|demo-legal|legal-firms\.json|legal-events\.json|legal-partners\.json/.test(read(f)));
  check("no API route returns demo records", apiAny.length === 0, apiAny.join(", "));
}

console.log("\n(2) Demo Mode files make no network or database calls");
{
  const files = ["app/DemoWorkspace.tsx", "app/DemoIcpStep.tsx", "app/DemoMarketStep.tsx", "app/DemoPartnersStep.tsx", "lib/demo-icp.ts", "lib/demo-rewrite.ts", "lib/demo-market.ts", "lib/demo-partners.ts", "lib/demo-legal.ts"];
  for (const f of files) {
    const s = read(f);
    check(`${f}: no fetch / XMLHttpRequest / sendBeacon / WebSocket`, !/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource/.test(s));
    check(`${f}: no database or server imports`, !/@prisma|from ["']\.\/db["']|from ["']@\/lib\/db["']|lib\/gemini|lib\/hunter|lib\/serper|from ["']next\/server["']/.test(s));
  }
  const ws = read("app/DemoWorkspace.tsx");
  check("outreach and partners get offline stubs, never real call functions", /post=\{OFFLINE\}/.test(ws) && /call=\{OFFLINE\}/.test(ws));
  check("demo mode renders the Demo Mode steps and no live-only tabs", !/ConfigTab|CompetitorTab|PartnersTab|LiveWorkspace|AddCompanyModal/.test(ws));
}

console.log("\n(3) Conversational ICP filtering (local)");
{
  const all = buildDemoCompanies();
  check("the demo dataset is loaded", all.length >= 10, String(all.length));
  const tools = [...new Set(all.flatMap((c) => c.detectedTools))];
  const names = all.map((c) => c.name);
  const r = parseDemoIcp("Firms with 15+ offices and recent growth, no Taft", tools, names);
  check("understands offices, growth and an exclusion", r.filters.minOffices === 15 && r.filters.requireGrowth === true && r.filters.exclude.some((x) => /Taft/.test(x)), JSON.stringify(r.filters));
  const { kept, dropped } = applyDemoIcp(all, r.filters);
  check("every kept firm really has 15+ offices and a growth signal", kept.every((c) => (c.estimatedLocations ?? 0) >= 15 && (c.demo?.growth.length ?? 0) > 0));
  check("Taft is excluded and the reason is given", !kept.some((c) => /Taft/.test(c.name)) && dropped.some((d) => /Taft/.test(d.company.name) && /excluded/i.test(d.reason)));
  check("kept + dropped covers every firm", kept.length + dropped.length === all.length);
  const range = parseDemoIcp("10 to 25 offices and 200 to 1500 attorneys", [], []);
  check("understands ranges", range.filters.minOffices === 10 && range.filters.maxOffices === 25 && range.filters.minStaff === 200 && range.filters.maxStaff === 1500, JSON.stringify(range.filters));
  const rev = parseDemoIcp("revenue over $300M", [], []);
  check("understands revenue", rev.filters.minRevenueM === 300);
  const revDrop = applyDemoIcp(all, rev.filters);
  check("firms without a published revenue are dropped, not guessed", revDrop.dropped.some((d) => /not published/i.test(d.reason)) && revDrop.kept.every((c) => (c.revenueUsdM ?? 0) >= 300));
  if (tools[0]) { const t = parseDemoIcp(`firms that use ${tools[0].split(" (")[0]}`, tools, names); check("understands a technology named in public sources", t.filters.tools.includes(tools[0])); }
  const junk = parseDemoIcp("firms that love dogs", [], []);
  check("says what it did not understand and changes nothing", junk.ignored.length > 0 && !hasFilters(junk.filters));
  check("clearing filters restores every firm", applyDemoIcp(all, EMPTY_FILTERS).kept.length === all.length);
}

console.log("\n(4) Local rewrite never adds an unverified fact");
{
  const [c] = buildDemoCompanies().filter((x) => x.demo && x.demo.growth.length > 1);
  const base = { subject: c.draft!.subject, body: c.draft!.body };
  const a = demoRewrite(c, base, "make it tighter");
  check("tighter feedback shortens the email", a.body.split(/\s+/).length < base.body.split(/\s+/).length, `${a.body.split(/\s+/).length} vs ${base.body.split(/\s+/).length}`);
  const b = demoRewrite(c, base, "use a different recent news hook");
  check("a different hook uses another verified headline", b.body !== base.body && c.demo!.growth.some((g) => b.body.includes(g.headline.replace(/[.\s]+$/, ""))));
  const d = demoRewrite(c, base, "focus on Clio-to-warehouse sync");
  check("a tool is only mentioned if public sources name it for this firm", c.detectedTools.some((t) => /clio/i.test(t)) ? /clio/i.test(d.body) : !/clio/i.test(d.body) && /not named/i.test(d.note), d.note);
  check("every rewrite keeps the four-part email under 120 words", [a, b, d].every((r) => r.body.split(/\s+/).length < 120));
  check("the note says no AI was used", /no AI/.test(a.note));
}

console.log("\n(5) Demo narrative and partners are static and honest");
{
  const parts = buildDemoNarrative(buildDemoCompanies());
  check("four parts", parts.length === 4 && parts.map((p) => p.id).join("") === "1234");
  check("rival material is labelled not verified", parts[1].basedOn.every((b) => b.unverified) && parts[2].basedOn.every((b) => b.unverified));
  check("no competitor is named in the wedge", !/clio|lawmatics|hubspot|mailchimp|hightouch|growthloop|activecampaign/i.test(parts[3].sentences.join(" ")));
  const partners = buildDemoPartners();
  check("every demo partner score is the sum of its four criteria and every source has a quote", partners.every((p) => p.criteria.length === 4 && p.score === p.criteria.reduce((a, c) => a + c.points, 0) && p.sources.every((s) => s.quote && s.url)));
  check("partner drafts never name a competitor", partners.every((p) => !/hightouch|growthloop|lawmatics|clio grow/i.test(p.draft.body)));
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) { console.log("Failed:\n - " + failures.join("\n - ")); process.exit(1); }
