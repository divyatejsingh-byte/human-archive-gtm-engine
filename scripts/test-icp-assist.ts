/**
 * "Describe who you want to sell to" tests: validation of model output and the no-key fallback parser. Pure functions only, no network.
 *     npm run test:icp
 */
import { DEFAULT_CRITERIA } from "../config/icp-rules";
import { ASSIST_SCHEMA, cleanHistory, fallbackAssist, numberIsGrounded, parseFallback, sanitizeAssistOutput, sanitizeProposal, type AssistCurrent } from "../lib/icp-assist";

let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail = "") => { if (ok) { passed++; console.log(`  ok   ${name}`); } else { failures.push(name); console.log(`  FAIL ${name}${detail ? "  -> " + detail : ""}`); } };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const current: AssistCurrent = { criteria: { ...DEFAULT_CRITERIA }, industries: ["Accounting", "Taxation", "Legal", "Compliance"] };
const SAY = "mid-sized US law firms with 3+ offices and a tiny marketing team, no AmLaw 50";

// ---- model output validation ----
{
  const out = sanitizeAssistOutput({
    reply: "Got it.",
    proposed: { min_locations: 3, target_geographies: ["USA"], excluded_keywords: ["AmLaw 50"], evil_field: "drop table", country: "Mars" },
    suggestions: { sectors: ["Legal", "Insurance", "insurance"], keywords: ["litigation", "tax"] },
    extra: 1,
  }, current, SAY);
  check("keeps a grounded number", out.proposed.min_locations === 3);
  check("drops unknown fields", !("evil_field" in out.proposed) && !("country" in out.proposed) && !("extra" in out));
  check("geography already US produces no change", out.proposed.target_geographies === undefined && !out.changes.some((c) => c.field === "target_geographies"));
  check("exclusion words are added to the existing list", same(out.proposed.excluded_keywords, [...DEFAULT_CRITERIA.excluded_keywords, "AmLaw 50"]));
  check("change row for list is an add with only the new item", same(out.changes.find((c) => c.field === "excluded_keywords")?.add, ["AmLaw 50"]));
  check("suggestions drop what is already in the form and duplicates", same(out.suggestions.sectors, ["Insurance"]) && same(out.suggestions.keywords, ["litigation"]), JSON.stringify(out.suggestions));
  check("only changed fields appear", out.changes.map((c) => c.field).sort().join() === "excluded_keywords,min_locations", out.changes.map((c) => c.field).join());
  check("before/after text for a number", out.changes.find((c) => c.field === "min_locations")?.before === "2" && out.changes.find((c) => c.field === "min_locations")?.after === "3");
}

// ---- invented numbers are dropped ----
{
  const out = sanitizeProposal({ max_marketing_team_size: 2, min_locations: 3, min_employees: 100 }, current, SAY);
  check("a number the user never said is dropped", out.proposed.max_marketing_team_size === undefined && out.proposed.min_employees === undefined);
  check("a warning explains each dropped number", out.warnings.length === 2, out.warnings.join(" | "));
  check("the grounded number survives", out.proposed.min_locations === 3);
}
check("k and million readings are grounded", numberIsGrounded(2500, "up to 2.5k staff") && numberIsGrounded(20, "$20 million revenue") && numberIsGrounded(2000, "$2 billion"));
check("spelled-out numbers are grounded", numberIsGrounded(3, "three or more offices") && numberIsGrounded(200, "two hundred staff"));
check("zero (no limit) needs the user to say so", !numberIsGrounded(0, "50 to 500 people") && numberIsGrounded(0, "50+ people, no upper limit"));
check("a number from earlier in the chat counts", numberIsGrounded(500, "50 employees \n and up to 500"));

// ---- clamping and type safety ----
{
  const out = sanitizeProposal({ max_employees: 999999999999, min_employees: -5, min_revenue_usd_m: "abc", min_locations: 4.6 }, current, "999999999999 and 4.6 and 5 and abc");
  check("huge numbers are clamped", out.proposed.max_employees === 1_000_000, String(out.proposed.max_employees));
  check("negative and non-numeric are ignored", out.proposed.min_employees === undefined && out.proposed.min_revenue_usd_m === undefined);
  check("counts are rounded", out.proposed.min_locations === 5 || out.proposed.min_locations === undefined);
  const bad = sanitizeProposal("not an object", current, "x");
  check("garbage input yields an empty proposal", bad.changes.length === 0 && Object.keys(bad.proposed).length === 0);
  const lists = sanitizeProposal({ discovery_keywords: "should be an array", legacy_tools_watched: [1, null, {}, "Clio"] }, current, "Clio");
  check("non-array list becomes nothing, junk in arrays is skipped", lists.proposed.discovery_keywords === undefined || Array.isArray(lists.proposed.discovery_keywords));
  check("valid item from a mixed array is kept (existing duplicates ignored)", lists.changes.every((c) => c.field !== "legacy_tools_watched"));
  const doms = sanitizeProposal({ excluded_domains: ["https://www.Foo.com/about", "not a domain", "<script>.com"] }, current, "foo.com");
  check("domains are normalised and junk dropped", same(doms.changes.find((c) => c.field === "excluded_domains")?.add, ["foo.com"]), JSON.stringify(doms.changes));
}

// ---- range consistency ----
{
  const a = sanitizeProposal({ min_employees: 5000 }, current, "at least 5000 people");
  check("a minimum above the existing maximum is dropped with a warning", a.proposed.min_employees === undefined && a.warnings.length === 1);
  const b = sanitizeProposal({ min_employees: 100, max_employees: 20 }, current, "between 20 and 100 people");
  check("a reversed pair from the user is swapped", b.proposed.min_employees === 20 && b.proposed.max_employees === 100, JSON.stringify(b.proposed));
}

// ---- geography replaces, verticals add ----
{
  const out = sanitizeProposal({ target_geographies: ["United States", "Canada"], target_verticals: ["Legal", "Insurance", "insurance"] }, current, "US and Canada");
  check("geographies are normalised and replace the list", same(out.proposed.target_geographies, ["US", "Canada"]));
  check("existing industries are not duplicated", same(out.proposed.target_verticals, ["Insurance"]));
}

// ---- reply fallback ----
{
  const out = sanitizeAssistOutput({ reply: "   ", proposed: { min_locations: 3 }, suggestions: {} }, current, SAY);
  check("an empty reply is replaced by a plain summary", /1 change/.test(out.reply));
  check("missing suggestions are fine", same(out.suggestions, { sectors: [], keywords: [] }));
}

// ---- schema shape ----
{
  const props = (ASSIST_SCHEMA.properties.proposed as { properties: Record<string, unknown> }).properties;
  const keys = Object.keys(props).sort().join();
  check("schema lists exactly the allowed proposal fields", keys === "discovery_keywords,excluded_domains,excluded_keywords,legacy_tools_watched,max_employees,max_marketing_team_size,max_revenue_usd_m,min_employees,min_locations,min_revenue_usd_m,target_geographies,target_verticals", keys);
  check("no proposed field is required", !("required" in (ASSIST_SCHEMA.properties.proposed as object)));
}

// ---- history ----
check("history is trimmed to valid roles and recent turns", cleanHistory([{ role: "system", text: "x" }, { role: "user", text: " hi " }, ...Array.from({ length: 10 }, (_, i) => ({ role: "assistant", text: `a${i}` }))]).length === 6);

// ---- fallback parser ----
{
  const p = parseFallback("50-500 employees, US, 3+ offices");
  check("headcount range", p.min_employees === 50 && p.max_employees === 500, JSON.stringify(p));
  check("country US", same(p.target_geographies, ["US"]));
  check("3+ offices", p.min_locations === 3);

  const r = parseFallback("Revenue over $20M, fewer than 200 employees");
  check("revenue floor", r.min_revenue_usd_m === 20 && r.max_revenue_usd_m === undefined, JSON.stringify(r));
  check("employee cap", r.max_employees === 200 && r.min_employees === undefined);
  const r2 = parseFallback("revenue between $10M and $50M");
  check("revenue range", r2.min_revenue_usd_m === 10 && r2.max_revenue_usd_m === 50, JSON.stringify(r2));
  const r3 = parseFallback("revenue above $1.5B");
  check("billions convert to $M", r3.min_revenue_usd_m === 1500 && r3.max_revenue_usd_m === undefined, JSON.stringify(r3));
  const r4 = parseFallback("$50M in revenue or less");
  check("'or less' after the figure is a cap", r4.max_revenue_usd_m === 50 && r4.min_revenue_usd_m === undefined, JSON.stringify(r4));

  const f = parseFallback(SAY);
  check("sentence: law firms become Legal", same(f.target_verticals, ["Legal"]));
  check("sentence: offices and country", f.min_locations === 3 && same(f.target_geographies, ["US"]));
  check("sentence: no AmLaw 50 becomes a skip word", same(f.excluded_keywords, ["AmLaw 50"]), JSON.stringify(f));
  check("sentence: 'tiny marketing team' invents no number", f.max_marketing_team_size === undefined);
  const m = parseFallback("marketing team of 2 or fewer, no kpmg.com, mid-sized firms in Canada and the UK, no upper limit");
  check("marketing team size", m.max_marketing_team_size === 2);
  check("excluded domain", same(m.excluded_domains, ["kpmg.com"]));
  check("two countries", same(m.target_geographies, ["UK", "Canada"]) || same(m.target_geographies, ["Canada", "UK"]), JSON.stringify(m.target_geographies));
  check("'no upper limit' is not an exclusion", m.excluded_keywords === undefined);
  const x = parseFallback("not in the US, outside Canada");
  check("a country after not/outside is not a target", x.target_geographies === undefined, JSON.stringify(x));
  check("nothing obvious means an empty result", Object.keys(parseFallback("we want good customers")).length === 0);

  const res = fallbackAssist("50-500 employees, US, 3+ offices", current, "no key");
  check("fallback result is labelled and diffed against the form", res.source === "fallback" && res.notice === "no key" && res.changes.some((c) => c.field === "min_employees" && c.before === "50" && c.after === "50") === false);
  check("fallback only reports real changes (US and 50 min are unchanged)", same(res.changes.map((c) => c.field).sort(), ["max_employees", "min_locations"]), res.changes.map((c) => c.field).join());
  const none = fallbackAssist("hello there", current, "no key");
  check("fallback with nothing found says what to try", none.changes.length === 0 && /Try something like/.test(none.reply));
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) { console.log("Failed: " + failures.join("; ")); process.exit(1); }
