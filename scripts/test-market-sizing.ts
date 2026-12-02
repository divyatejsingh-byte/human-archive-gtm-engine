/** Market-sizing tests (run by both `npm run test:icp` and `npm run test:demo`).  Pure: no network, no database. */
import { readFileSync } from "node:fs";
import path from "node:path";
import { BRACKETS, DEFAULT_ASSUMPTIONS, officeShare, resolveStates, ringRadii, sectorsFromIndustries, sizeMarket, type SectorId, type SizingInput } from "../lib/us-market-sizing";
import { applyDemoIcp, EMPTY_FILTERS, parseDemoIcp } from "../lib/demo-icp";
import { buildDemoCompanies } from "../lib/demo-legal";
import susb from "../lib/data/susb-2021.json";

const root = path.resolve(__dirname, "..");
let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail = "") => { if (ok) { passed++; console.log(`  ok   ${name}`); } else { failures.push(name); console.log(`  FAIL ${name}${detail ? "  -> " + detail : ""}`); } };
const base: SizingInput = { sectors: ["5411"], minEmployees: 50, minRevenueM: 20, regions: [], minOffices: 0, warehouse: false };

console.log("\n(1) Census table is real");
{
  const d = (susb as unknown as { data: Record<string, { US: { total: [number, number]; b: Record<string, [number, number]> } }> }).data;
  const sum = (n: string, from: number) => BRACKETS.filter((b) => b.lo >= from).reduce((a, b) => a + (d[n].US.b[b.key]?.[0] ?? 0), 0);
  check("Legal Services: 170,167 US employer firms in total (Census SUSB 2021)", d["5411"].US.total[0] === 170167);
  check("Legal Services: 2,648 firms with 50+ employees and 1,256 with 100+", sum("5411", 50) === 2648 && sum("5411", 100) === 1256);
  check("Legal Services TAM (20+ employees) is 7,923", Math.round(sizeMarket(base).tam.firms) === 7923);
  check("all four sectors are present with every bracket", (["5411", "5412", "5416", "523"] as SectorId[]).every((s) => BRACKETS.every((b) => !!d[s].US.b[b.key])));
  const dd = (susb as unknown as { data: Record<string, Record<string, unknown>> }).data;
  check("state weights exist for all 50 states, DC and the US (NAICS 54 and 52)", Object.keys(dd["54"]).length === 52 && Object.keys(dd["52"]).length === 52);
}

console.log("\n(2) Demo baseline: US Legal, 50+ people, $20M+ revenue");
{
  const r = sizeMarket(base);
  // $20M at $250K revenue per employee = 80 employees; the 75-99 bracket is split evenly (470 firms x 20/25)
  const expected = Math.round(470 * (100 - 80) / 25 + 466 + 187 + 187 + 96 + 58 + 64 + 42 + 61 + 28 + 14 + 18 + 35);
  check("starting SAM is firms with 80+ employees (the $20M floor), shown with its working", Math.round(r.sam.firms) === expected, `${r.sam.firms} vs ${expected}`);
  check("effective headcount floor is 80 for legal at $20M", r.effectiveMinEmployees["5411"] === 80);
  check("the steps are labelled Census or Modeled", r.steps.every((s) => s.kind === "census" || s.kind === "modeled") && r.steps.some((s) => s.kind === "modeled"));
  check("SOM defaults: 250 accounts, 6.5% wins, $175K each", r.som.firms === 250 && Math.abs(r.som.wins - 16.25) < 1e-9 && Math.abs(r.som.potential - 16.25 * 175000) < 1);
}

console.log("\n(3) SOM <= SAM <= TAM for every combination");
{
  const sets: SectorId[][] = [[], ["5411"], ["5412"], ["5416"], ["523"], ["5411", "5412"], ["5411", "5412", "5416", "523"]];
  const heads = [0, 10, 20, 50, 80, 100, 250, 500, 1000, 5000, 20000];
  const revs = [0, 5, 20, 100, 1000];
  const regions = [[], ["Northeast"], ["Midwest"], ["South"], ["West"], ["Texas"], ["California", "New York"], ["West Virginia"], ["Wyoming"]];
  const offices = [0, 1, 2, 5, 15, 50];
  const caps = [0, 150, 300, 100000];
  let n = 0, bad = "";
  for (const sectors of sets) for (const minEmployees of heads) for (const minRevenueM of revs) for (const rg of regions) for (const minOffices of offices) for (const warehouse of [false, true]) for (const reachCapacity of caps) {
    const r = sizeMarket({ sectors, minEmployees, minRevenueM, regions: rg, minOffices, warehouse }, { reachCapacity });
    n++;
    const ok = r.som.firms <= r.sam.firms && r.sam.firms <= r.tam.firms && r.som.potential <= r.sam.potential + 1e-6 && r.sam.potential <= r.tam.potential + 1e-6 && r.som.wins <= r.som.firms && [r.tam.firms, r.sam.firms, r.som.firms].every((x) => Number.isFinite(x) && x >= 0);
    if (!ok && !bad) bad = JSON.stringify({ sectors, minEmployees, minRevenueM, rg, minOffices, warehouse, reachCapacity, r: [r.tam.firms, r.sam.firms, r.som.firms] });
  }
  check(`holds across ${n.toLocaleString("en-US")} combinations (firms and dollars)`, !bad, bad);
  const radii = [[7923, 1632, 250], [7923, 0, 0], [7923, 7923, 250], [100, 100, 100], [7923, 5, 5], [0, 0, 0]].map((a) => ringRadii(a[0], a[1], a[2]));
  check("the three circles are strictly nested for every case (SOM inside SAM inside TAM)", radii.every((r) => r.som < r.sam && r.sam < r.tam && r.som > 0), JSON.stringify(radii));
}

console.log("\n(4) Narrowing never grows the market");
{
  const nonIncreasing = (xs: number[]) => xs.every((x, i) => i === 0 || x <= xs[i - 1] + 1e-9);
  const sam = (o: Partial<SizingInput>) => sizeMarket({ ...base, ...o }).sam.firms;
  const sweep = (key: keyof SizingInput, values: number[], extra: Partial<SizingInput> = {}) => values.map((v) => sam({ ...extra, [key]: v } as Partial<SizingInput>));
  check("a higher headcount floor shrinks SAM (20, 50, 100, 250, 500, 1000, 2500)", nonIncreasing(sweep("minEmployees", [20, 50, 100, 250, 500, 1000, 2500], { minRevenueM: 0 })));
  check("a higher headcount floor shrinks SAM in every industry", (["5411", "5412", "5416", "523"] as SectorId[]).every((s) => nonIncreasing([20, 50, 100, 250, 500].map((m) => sam({ sectors: [s], minEmployees: m, minRevenueM: 0 })))));
  check("more offices required shrinks SAM (1, 2, 3, 5, 10, 15, 25)", nonIncreasing(sweep("minOffices", [1, 2, 3, 5, 10, 15, 25])));
  check("15+ offices is a strict, large cut", sam({ minOffices: 15 }) < sam({ minOffices: 0 }) * 0.5);
  check("a higher revenue floor shrinks SAM", nonIncreasing(sweep("minRevenueM", [0, 5, 20, 50, 100, 500])));
  check("a region is a subset of the whole US", sam({ regions: ["Northeast"] }) < sam({ regions: [] }) && sam({ regions: ["Texas"] }) < sam({ regions: ["South"] }));
  check("the four regions add back up to about the whole US (state weights are shares)", Math.abs(["Northeast", "Midwest", "South", "West"].reduce((a, r) => a + sam({ regions: [r] }), 0) - sam({ regions: [] })) / sam({ regions: [] }) < 0.02);
  check("requiring a data warehouse shrinks SAM", sam({ warehouse: true }) < sam({ warehouse: false }));
  check("adding an industry never shrinks TAM or SAM", sizeMarket({ ...base, sectors: ["5411", "5412"] }).sam.firms >= sam({}) && sizeMarket({ ...base, sectors: ["5411", "5412"] }).tam.firms >= sizeMarket(base).tam.firms);
  check("a bigger win rate or contract value changes dollars, never firm counts", sizeMarket(base, { acv: 300000, winRate: 0.08 }).sam.firms === sizeMarket(base).sam.firms && sizeMarket(base, { acv: 300000 }).sam.potential > sizeMarket(base).sam.potential);
  check("office share is monotone and bounded", [1, 2, 3, 5, 10, 20].every((n, i, a) => i === 0 || officeShare(1.6, n) <= officeShare(1.6, a[i - 1])) && officeShare(1.6, 1) === 1 && officeShare(1, 2) === 0);
  check("state names, regions and postal codes resolve; unknown places are ignored", resolveStates(["Northeast"]).length === 9 && resolveStates(["texas", "CA", "Atlantis"]).join() === "TX,CA");
}

console.log("\n(5) Demo Mode: typing plain English changes SAM and SOM, with no server calls");
{
  const all = buildDemoCompanies();
  const tools = [...new Set(all.flatMap((c) => c.detectedTools))], names = all.map((c) => c.name);
  const toInput = (f: typeof EMPTY_FILTERS): SizingInput => ({ sectors: ["5411"], minEmployees: f.minStaff ?? 50, minRevenueM: f.minRevenueM ?? 20, regions: f.regions, minOffices: f.minOffices ?? 0, warehouse: f.warehouse });
  const start = sizeMarket(toInput(EMPTY_FILTERS));
  const p1 = parseDemoIcp("firms with 15+ offices", tools, names);
  const p2 = parseDemoIcp("100+ employees in Northeast", tools, names);
  const p3 = parseDemoIcp("firms with a cloud data warehouse in West Virginia", tools, names);
  check("'15+ offices' shrinks SAM", p1.filters.minOffices === 15 && sizeMarket(toInput(p1.filters)).sam.firms < start.sam.firms);
  check("'100+ employees in Northeast' sets the headcount and the region and shrinks SAM", p2.filters.minStaff === 100 && p2.filters.regions.includes("Northeast") && sizeMarket(toInput(p2.filters)).sam.firms < start.sam.firms);
  check("'cloud data warehouse in West Virginia' is read as a state (not 'the West') plus a warehouse need", p3.filters.warehouse && p3.filters.regions.join() === "West Virginia", JSON.stringify(p3.filters.regions));
  const ne = parseDemoIcp("Northeast", tools, names).filters, mw = parseDemoIcp("Midwest", tools, names).filters, sth = parseDemoIcp("South", tools, names).filters, we = parseDemoIcp("West", tools, names).filters;
  const NE = applyDemoIcp(all, ne), MW = applyDemoIcp(all, mw), SO = applyDemoIcp(all, sth), WE = applyDemoIcp(all, we);
  check("a region filters the 12 firms by their confirmed office states (every kept firm has one; every dropped firm has none)", [[NE, ["CT", "ME", "MA", "NH", "RI", "VT", "NJ", "NY", "PA"]], [MW, ["IL", "IN", "MI", "OH", "WI", "IA", "KS", "MN", "MO", "NE", "ND", "SD"]], [SO, ["DE", "DC", "FL", "GA", "MD", "NC", "SC", "VA", "WV", "AL", "KY", "MS", "TN", "AR", "LA", "OK", "TX"]], [WE, ["AZ", "CO", "ID", "MT", "NV", "NM", "UT", "WY", "AK", "CA", "HI", "OR", "WA"]]].every(([r, st]) => (r as typeof NE).kept.every((c) => c.demo!.officeStates.some((x) => (st as string[]).includes(x))) && (r as typeof NE).dropped.every((d) => !d.company.demo!.officeStates.some((x) => (st as string[]).includes(x)))));
  check("every region keeps some firms and drops none it should keep (a firm with offices in several regions shows in each)", [NE, MW, SO, WE].every((r) => r.kept.length > 0) && NE.kept.length + MW.kept.length + SO.kept.length + WE.kept.length >= all.length);
  check("a dropped firm says why: no confirmed office in the region", NE.dropped.every((d) => /No confirmed office in Northeast/.test(d.reason)));
  check("the sizing card and the pipeline respond to the same words (region shrinks SAM and the firm list together)", sizeMarket(toInput(ne)).sam.firms < start.sam.firms && NE.kept.length <= all.length);
  check("office states come only from cities confirmed on the firms' own pages, each with a state", all.every((c) => c.demo!.officePlaces.every((p) => p.city && /^[A-Z]{2}$/.test(p.state)) && c.demo!.officeStates.length > 0));
  check("the warehouse need still never filters the 12 firms", applyDemoIcp(all, p3.filters).kept.length <= all.length && applyDemoIcp(all, parseDemoIcp("cloud data warehouse", tools, names).filters).kept.length === all.length);
  const narrowing = ["firms with 15+ offices", "100+ employees in Northeast", "more than 500 attorneys", "revenue over $300M", "cloud data warehouse"];
  let acc = EMPTY_FILTERS, prev = start.sam.firms, ok = true;
  for (const t of narrowing) { acc = parseDemoIcp(t, tools, names, acc).filters; const s = sizeMarket(toInput(acc)); if (!(s.som.firms <= s.sam.firms && s.sam.firms <= s.tam.firms && s.sam.firms <= prev + 1e-9)) ok = false; prev = s.sam.firms; }
  check("stacking narrowing prompts keeps SOM <= SAM <= TAM and SAM only shrinks", ok);
  // widening phrases (a lower office count, another region) may grow SAM again, but the order SOM <= SAM <= TAM must still hold
  let acc2 = EMPTY_FILTERS, ok2 = true;
  for (const t of ["firms with 15+ offices", "10 to 25 offices in the Midwest", "in Texas and California", "more than 500 attorneys", "no limit on revenue", "cloud data warehouse", "in the South"]) { acc2 = parseDemoIcp(t, tools, names, acc2).filters; const s = sizeMarket(toInput(acc2)); if (!(s.som.firms <= s.sam.firms && s.sam.firms <= s.tam.firms)) ok2 = false; }
  check("any sequence of prompts keeps SOM <= SAM <= TAM", ok2);
  for (const f of ["lib/us-market-sizing.ts", "app/MarketSizingCard.tsx", "lib/demo-icp.ts", "app/DemoIcpStep.tsx"]) {
    const s = readFileSync(path.join(root, f), "utf8");
    check(`${f}: no fetch, XMLHttpRequest, sendBeacon, WebSocket, database or server imports`, !/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|@prisma|\/db["']|next\/server/.test(s));
  }
  check("Demo Step 01 shows the card; Live Step 01 shows the card from the rules on screen", /MarketSizingCard/.test(readFileSync(path.join(root, "app/DemoIcpStep.tsx"), "utf8")) && /MarketSizingCard input=\{sizing\}/.test(readFileSync(path.join(root, "app/ConfigTab.tsx"), "utf8")) && /c\.min_employees/.test(readFileSync(path.join(root, "app/ConfigTab.tsx"), "utf8")));
}

console.log("\n(6) Live Step 01 reads the audience rules");
{
  const m = sectorsFromIndustries([{ key: "accounting", label: "Accounting" }, { key: "taxation", label: "Taxation" }, { key: "legal", label: "Legal" }, { key: "compliance", label: "Compliance" }, { key: "other", label: "Other" }, { key: "dental", label: "Dental" }]);
  check("accounting and taxation map to NAICS 5412, legal to 5411, compliance to 5416", m.sectors.sort().join() === "5411,5412,5416");
  check("an industry the Census card does not cover is reported, not guessed", m.unmapped.join() === "Dental");
  const wealth = sectorsFromIndustries([{ key: "wealth", label: "Wealth management" }]);
  check("wealth management maps to NAICS 523", wealth.sectors.join() === "523");
  const live = sizeMarket({ sectors: m.sectors, minEmployees: 50, minRevenueM: 20, regions: [], minOffices: 2, warehouse: false });
  const tighter = sizeMarket({ sectors: m.sectors, minEmployees: 100, minRevenueM: 20, regions: [], minOffices: 2, warehouse: false });
  check("editing a rule (50 to 100 employees) updates the live numbers immediately and downward", tighter.sam.firms < live.sam.firms && live.tam.firms === tighter.tam.firms);
  check("no assumptions are hidden: all modelled numbers live in DEFAULT_ASSUMPTIONS", DEFAULT_ASSUMPTIONS.acv === 175000 && DEFAULT_ASSUMPTIONS.reachCapacity === 250 && DEFAULT_ASSUMPTIONS.winRate === 0.065);
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) { console.log("Failed:\n - " + failures.join("\n - ")); process.exit(1); }
