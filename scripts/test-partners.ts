/**
 * Channel Partners tests: decision-maker scraping and the Hunter-to-Apollo "Get Email & Phone" waterfall.
 * Everything external (the agency website, Gemini, Hunter, Apollo) is mocked, so no credit is ever spent.
 *
 *   npm run test:partners        (uses a throwaway SQLite file, prisma/test-partners.db, created and deleted by the script)
 */
import { execSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "..");
const dbFile = path.join(root, "prisma", "test-partners.db");
process.env.DATABASE_URL = "file:./test-partners.db";
process.env.HUNTER_API_KEY = "hunter-test-key";
process.env.APOLLO_API_KEY = "apollo-test-key";
delete process.env.HUNTER_TEST_MODE;
delete process.env.HUNTER_DAILY_CREDIT_LIMIT;

let passed = 0;
const failures: string[] = [];
function check(name: string, ok: boolean, detail = "") {
  if (ok) { passed++; console.log(`  ok   ${name}`); } else { failures.push(name); console.log(`  FAIL ${name}${detail ? "  -> " + detail : ""}`); }
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function main() {
  console.log("Creating a throwaway database…");
  for (const f of [dbFile, dbFile + "-journal"]) if (existsSync(f)) rmSync(f);
  execSync("npx prisma db push --skip-generate --accept-data-loss", { cwd: root, stdio: "pipe", env: process.env });

  const { db } = await import("../lib/db");
  const { scanPartner } = await import("../lib/partner-discovery");
  const { extractLeadership } = await import("../lib/partner-leadership");
  const { setWaterfallIO, enrichPartner, enrichLead } = await import("../lib/enrichment-waterfall");

  // Any network call to Hunter or Apollo that is NOT going through the injected layer fails the test outright.
  const realFetch = globalThis.fetch;
  let strayCalls = 0;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = String(input);
    if (/hunter\.io|apollo\.io/.test(u)) { strayCalls++; throw new Error("unexpected direct call to " + u); }
    return realFetch(input, init);
  }) as typeof fetch;

  /** A fake Hunter + Apollo. `script` decides the behaviour; every call is recorded. */
  interface Calls { hunterAccount: number; hunterFinder: string[]; hunterDomain: string[]; hunterVerify: number; apolloMatch: { headers: Record<string, string>; body: Record<string, unknown> }[]; apolloSearch: number; order: string[] }
  function fakeProviders(script: {
    finder?: (n: number) => Response; domain?: () => Response; accountAvailable?: (n: number) => number; apolloMatch?: (n: number, body: Record<string, unknown>) => Response; apolloSearch?: () => Response;
  }) {
    const calls: Calls = { hunterAccount: 0, hunterFinder: [], hunterDomain: [], hunterVerify: 0, apolloMatch: [], apolloSearch: 0, order: [] };
    const total = () => calls.hunterFinder.length + calls.hunterDomain.length + calls.hunterVerify + calls.apolloMatch.length + calls.apolloSearch;
    setWaterfallIO({
      sleep: async () => undefined,
      http: async (url, init) => {
        if (url.includes("hunter.io/v2/account")) { calls.hunterAccount++; return json({ data: { reset_date: "2099-01-01", requests: { searches: { available: script.accountAvailable ? script.accountAvailable(calls.hunterAccount) : 25, used: 5 } } } }); }
        if (url.includes("hunter.io/v2/email-finder")) { calls.hunterFinder.push(url); calls.order.push("hunter:email-finder"); return script.finder!(calls.hunterFinder.length); }
        if (url.includes("hunter.io/v2/domain-search")) { calls.hunterDomain.push(url); calls.order.push("hunter:domain-search"); return script.domain!(); }
        if (url.includes("hunter.io/v2/email-verifier")) { calls.hunterVerify++; calls.order.push("hunter:verifier"); return json({ data: { status: "valid" } }); }
        if (url.includes("apollo.io/api/v1/people/match")) {
          const body = JSON.parse(String(init?.body ?? "{}"));
          calls.apolloMatch.push({ headers: init?.headers as Record<string, string>, body }); calls.order.push("apollo:match");
          return script.apolloMatch!(calls.apolloMatch.length, body);
        }
        if (url.includes("apollo.io/api/v1/mixed_people/api_search")) { calls.apolloSearch++; calls.order.push("apollo:search"); return script.apolloSearch!(); }
        throw new Error("unmocked url " + url);
      },
    });
    return { calls, total };
  }

  let seq = 0;
  const newPartner = async (extra: Record<string, unknown> = {}) => {
    seq++;
    return db.channelPartner.create({
      data: {
        name: `Agency ${seq}`, domain: `agency${seq}.example.com`, partnerFitScore: 80, status: "qualified", scanState: "scanned",
        pocName: "Jane Doe", pocFirstName: "Jane", pocLastName: "Doe", pocTitle: "Managing Partner", enrichmentSource: "website", ...extra,
      },
    });
  };
  const resetProviderState = () => db.providerState.deleteMany({});

  /* ================= (a) scan: Gemini reads the decision-maker, zero Hunter/Apollo calls ================= */
  console.log("\n(a) Scan extracts the decision-maker with zero Hunter/Apollo calls");
  {
    const pages = [
      { kind: "home", url: "https://acme-agency.example.com/", text: "Acme Revenue Partners is a HubSpot and Snowflake consultancy for franchise and multi-location brands in Austin, Texas." },
      { kind: "team", url: "https://acme-agency.example.com/team", text: "Our team. Jane Doe, Managing Partner, leads client strategy. Marcus Lee, Senior Analyst. Questions? Call us on (512) 555-0143 any weekday." },
    ];
    const probe = fakeProviders({});
    const row = await db.channelPartner.create({ data: { name: "acme", domain: "acme-agency.example.com", scanState: "queued" } });
    let asked = 0;
    const logs = await scanPartner(row.id, {
      fetchPages: async () => ({ pages, brand: "Acme Revenue Partners" }),
      headcount: async () => 18,
      draft: async () => ({ mode: "test" }),
      leadership: (pg) => extractLeadership(pg, async () => { asked++; return { first_name: "Jane", last_name: "Doe", title: "Managing Partner", name_quote: "Jane Doe, Managing Partner, leads client strategy.", phone: "(512) 555-0143", phone_quote: "Call us on (512) 555-0143" }; }),
    });
    const after = await db.channelPartner.findUniqueOrThrow({ where: { id: row.id } });
    check("Gemini was asked to read the pages", asked === 1);
    check("poc_name saved from the site", after.pocName === "Jane Doe", String(after.pocName));
    check("poc_title saved from the site", after.pocTitle === "Managing Partner", String(after.pocTitle));
    check("first and last name split", after.pocFirstName === "Jane" && after.pocLastName === "Doe");
    check("public phone saved with source website", after.pocPhone === "(512) 555-0143" && after.phoneSource === "website", `${after.pocPhone} ${after.phoneSource}`);
    check("enrichment source is website, no email yet", after.enrichmentSource === "website" && !after.pocEmail);
    check("Hunter and Apollo flags untouched", after.hunterLookupDone === false && after.apolloLookupDone === false);
    check("zero Hunter/Apollo calls during the scan", probe.total() === 0 && probe.calls.hunterAccount === 0 && strayCalls === 0, `stray=${strayCalls}`);
    check("scan finished", after.scanState === "scanned", logs.join(" | "));

    // Grounding: a name or phone that the pages do not contain is dropped, never saved.
    const bad = await db.channelPartner.create({ data: { name: "x", domain: "ghost.example.com", scanState: "queued" } });
    await scanPartner(bad.id, {
      fetchPages: async () => ({ pages, brand: "Ghost" }), headcount: async () => 18, draft: async () => ({ mode: "test" }),
      leadership: (pg) => extractLeadership(pg, async () => ({ first_name: "John", last_name: "Smith", title: "CEO", name_quote: "John Smith, CEO, founded the firm in 2009.", phone: "(415) 999-0000", phone_quote: "" })),
    });
    const b = await db.channelPartner.findUniqueOrThrow({ where: { id: bad.id } });
    check("an invented name is rejected (no quote on the pages)", b.pocName === null && b.enrichmentSource === "none", String(b.pocName));
    check("an invented phone is not saved", b.pocPhone !== "(415) 999-0000");
    check("still zero Hunter/Apollo calls", probe.total() === 0 && strayCalls === 0);
  }

  /* ================= (b) on-demand: Hunter Email Finder is tried first ================= */
  console.log("\n(b) Get Email & Phone calls Hunter Email Finder first");
  {
    await resetProviderState();
    const p = await newPartner({ pocPhone: "(512) 555-0143", phoneSource: "website" });
    const { calls } = fakeProviders({ finder: () => json({ data: { email: "jane@" + p.domain, position: "Managing Partner", verification: { status: "valid" } } }) });
    const { result } = await enrichPartner(p.id);
    const after = await db.channelPartner.findUniqueOrThrow({ where: { id: p.id } });
    check("first provider call is Hunter Email Finder", calls.order[0] === "hunter:email-finder", calls.order.join(","));
    check("finder got the scraped first and last name", /first_name=Jane/.test(calls.hunterFinder[0]) && /last_name=Doe/.test(calls.hunterFinder[0]) && new RegExp("domain=" + p.domain.replace(/\./g, "\\.")).test(calls.hunterFinder[0]));
    check("email, status and source saved", after.pocEmail === "jane@" + p.domain && after.emailStatus === "valid" && after.enrichmentSource === "hunter", `${after.pocEmail} ${after.emailStatus} ${after.enrichmentSource}`);
    check("Hunter marked done; email + phone complete so Apollo not called", after.hunterLookupDone === true && after.apolloLookupDone === false && calls.apolloMatch.length === 0);
    check("website phone kept", after.pocPhone === "(512) 555-0143" && after.phoneSource === "website");
    check("result reports one Hunter call", result.calls.hunter === 1 && result.calls.apollo === 0, JSON.stringify(result.calls));
  }

  // No name on the site: Hunter Domain Search filtered by leadership titles
  console.log("\n(b2) No scraped name: Hunter Domain Search by leadership title");
  {
    await resetProviderState();
    const p = await newPartner({ pocName: null, pocFirstName: null, pocLastName: null, pocTitle: null, pocPhone: "(512) 555-0143", phoneSource: "website" });
    const { calls } = fakeProviders({ domain: () => json({ data: { emails: [
      { value: "intern@x.com", first_name: "Ian", last_name: "Intern", position: "Intern", confidence: 99 },
      { value: "sam@x.com", first_name: "Sam", last_name: "Rivera", position: "Founder", confidence: 90, verification: { status: "valid" } },
    ] } }) });
    await enrichPartner(p.id);
    const after = await db.channelPartner.findUniqueOrThrow({ where: { id: p.id } });
    check("domain search used with job_titles filter", calls.hunterDomain.length === 1 && /job_titles=/.test(calls.hunterDomain[0]) && calls.hunterFinder.length === 0);
    check("picked the leadership contact, not the intern", after.pocEmail === "sam@x.com" && after.pocName === "Sam Rivera" && after.pocTitle === "Founder", `${after.pocEmail} ${after.pocName}`);
  }

  /* ================= (c) automatic switch to Apollo when Hunter is out of credits ================= */
  const apolloOk = (n: number, body: Record<string, unknown>) => {
    if (body.poll_only) return json({ person: { first_name: "Jane", last_name: "Doe", title: "Managing Partner", email: "jane@apollo-found.com", email_status: "verified", phone_numbers: [{ sanitized_number: "+15125550199" }] }, phone_enrichment: { status: "completed" } });
    return json({ person: { first_name: "Jane", last_name: "Doe", title: "Managing Partner", email: "jane@apollo-found.com", email_status: "verified", phone_numbers: [] }, phone_enrichment: { status: "pending", request_id_str: "req_123" } });
  };
  const exhaustCases: { label: string; script: Parameters<typeof fakeProviders>[0]; hunterCalls: number }[] = [
    { label: "Hunter returns HTTP 429", script: { finder: () => json({ errors: [{ details: "rate limit" }] }, 429), accountAvailable: (n) => (n <= 1 ? 25 : 0), apolloMatch: apolloOk }, hunterCalls: 1 },
    { label: "Hunter returns HTTP 402 (insufficient credits)", script: { finder: () => json({ errors: [{ id: "payment_required", details: "You have used all your credits" }] }, 402), accountAvailable: (n) => (n <= 1 ? 25 : 0), apolloMatch: apolloOk }, hunterCalls: 1 },
    { label: "Hunter account shows 0 searches left", script: { finder: () => json({}), accountAvailable: () => 0, apolloMatch: apolloOk }, hunterCalls: 0 },
  ];
  for (const c of exhaustCases) {
    console.log(`\n(c) ${c.label}: switches to Apollo and gets email + phone`);
    await resetProviderState();
    const p = await newPartner();
    const { calls } = fakeProviders(c.script);
    const { result } = await enrichPartner(p.id);
    const after = await db.channelPartner.findUniqueOrThrow({ where: { id: p.id } });
    const state = await db.providerState.findUnique({ where: { provider: "hunter" } });
    check("Hunter email-finder attempts", calls.hunterFinder.length === c.hunterCalls, String(calls.hunterFinder.length));
    check("Apollo People Match called automatically", calls.apolloMatch.length >= 1 && calls.order.indexOf("apollo:match") > calls.order.indexOf("hunter:email-finder") - (c.hunterCalls ? 0 : 1000));
    check("Apollo auth header and phone reveal requested", calls.apolloMatch[0].headers["x-api-key"] === "apollo-test-key" && calls.apolloMatch[0].body.reveal_phone_number === true && calls.apolloMatch[0].body.first_name === "Jane");
    check("pending phone is polled with the request id", calls.apolloMatch.some((m) => m.body.poll_only === true && m.body.request_id_str === "req_123"));
    check("email saved from Apollo", after.pocEmail === "jane@apollo-found.com" && after.emailStatus === "valid" && after.enrichmentSource === "apollo", `${after.pocEmail} ${after.emailStatus} ${after.enrichmentSource}`);
    check("phone saved from Apollo", after.pocPhone === "(512) 555-0199" && after.phoneSource === "apollo", `${after.pocPhone} ${after.phoneSource}`);
    check("Apollo marked done; Hunter not marked done", after.apolloLookupDone === true && after.hunterLookupDone === false);
    check("Hunter exhaustion remembered", !!state?.exhaustedUntil && state.exhaustedUntil.getTime() > Date.now());
    check("result flags exhaustion", result.hunterExhausted === true);

    // (c2) the next partner does not even try Hunter email-finder while Hunter is known to be out
    const p2 = await newPartner();
    const f2 = fakeProviders(c.script);
    await enrichPartner(p2.id);
    check("next lookup skips Hunter and goes straight to Apollo", f2.calls.hunterFinder.length === 0 && f2.calls.apolloMatch.length >= 1);

    // (d) re-click is free
    const f3 = fakeProviders(c.script);
    const again = await enrichPartner(p.id);
    check("(d) re-click makes zero calls", f3.total() === 0 && f3.calls.hunterAccount === 0 && again.result.cached === true && again.saved === false);
  }

  // Apollo People Search when no name is known
  console.log("\n(c3) Hunter out of credits and no scraped name: Apollo People Search, then match");
  {
    await resetProviderState();
    const p = await newPartner({ pocName: null, pocFirstName: null, pocLastName: null, pocTitle: null });
    const { calls } = fakeProviders({
      domain: () => json({}, 429), accountAvailable: (n) => (n <= 1 ? 25 : 0),
      apolloSearch: () => json({ people: [{ id: "p1", first_name: "Nia", last_name: "Park", title: "Intern" }, { id: "p2", first_name: "Ravi", last_name: "Shah", title: "Managing Director" }] }),
      apolloMatch: () => json({ person: { first_name: "Ravi", last_name: "Shah", title: "Managing Director", email: "ravi@x.com", email_status: "likely to engage", phone_numbers: [{ raw_number: "(646) 555-0100" }] } }),
    });
    await enrichPartner(p.id);
    const after = await db.channelPartner.findUniqueOrThrow({ where: { id: p.id } });
    check("People Search used, then match for the senior person", calls.apolloSearch === 1 && calls.apolloMatch[0].body.last_name === "Shah" && calls.apolloMatch[0].body.id === "p2");
    check("email, name, phone saved", after.pocEmail === "ravi@x.com" && after.pocName === "Ravi Shah" && after.pocPhone === "(646) 555-0100" && after.emailStatus === "accept_all", `${after.pocName} ${after.pocPhone} ${after.emailStatus}`);
  }

  // Hunter works but has no phone: Apollo fills the gap, once
  console.log("\n(c4) Hunter returns email but no phone: Apollo runs once for the phone");
  {
    await resetProviderState();
    const p = await newPartner();
    const f = fakeProviders({
      finder: () => json({ data: { email: "jane@h.com", verification: { status: "valid" } } }),
      apolloMatch: () => json({ person: { first_name: "Jane", last_name: "Doe", email: "other@apollo.com", email_status: "verified", phone_numbers: [{ sanitized_number: "+15125550123" }] } }),
    });
    await enrichPartner(p.id);
    const after = await db.channelPartner.findUniqueOrThrow({ where: { id: p.id } });
    check("Hunter email kept, Apollo phone added", after.pocEmail === "jane@h.com" && after.enrichmentSource === "hunter" && after.pocPhone === "(512) 555-0123" && after.phoneSource === "apollo");
    check("both providers marked done", after.hunterLookupDone && after.apolloLookupDone);
    const f2 = fakeProviders({});
    const again = await enrichPartner(p.id);
    check("(d) complete contact: re-click is free", f2.total() === 0 && again.result.cached === true);
    void f;
  }

  // Both tried, nothing found: still no repeat calls
  console.log("\n(d2) Both providers tried and found nothing: re-click makes zero calls");
  {
    await resetProviderState();
    const p = await newPartner();
    fakeProviders({ finder: () => json({ data: { email: null } }), apolloMatch: () => json({ person: null }) });
    await enrichPartner(p.id);
    const mid = await db.channelPartner.findUniqueOrThrow({ where: { id: p.id } });
    check("both flags set after an empty result", mid.hunterLookupDone && mid.apolloLookupDone && !mid.pocEmail);
    const f = fakeProviders({});
    const again = await enrichPartner(p.id);
    check("re-click is free", f.total() === 0 && f.calls.hunterAccount === 0 && again.result.cached === true);
    // A failed Hunter call (server error) must NOT burn the once-only flag.
    const q = await newPartner();
    fakeProviders({ finder: () => json({}, 500), apolloMatch: () => json({ person: null }) });
    await enrichPartner(q.id);
    const qa = await db.channelPartner.findUniqueOrThrow({ where: { id: q.id } });
    check("a Hunter server error does not mark Hunter as done", qa.hunterLookupDone === false && qa.apolloLookupDone === true);
  }

  // Score gate
  console.log("\n(e) Only qualified partners (60+) can be enriched");
  {
    const p = await newPartner({ partnerFitScore: 45, status: "rejected" });
    const f = fakeProviders({});
    let threw = false;
    try { await enrichPartner(p.id); } catch { threw = true; }
    check("a low-score partner is refused with no calls", threw && f.total() === 0);
  }

  // Direct Leads reuse the same waterfall
  console.log("\n(f) Direct Leads use the same waterfall");
  {
    await resetProviderState();
    const c = await db.company.create({ data: { name: "Lead Co", domain: "leadco.example.com", pocName: "Pat Kim", pocTitle: "CEO" } });
    const f = fakeProviders({ finder: () => json({ data: { email: "pat@leadco.example.com", verification: { status: "valid" } } }), apolloMatch: () => json({ person: { first_name: "Pat", last_name: "Kim", phone_numbers: [{ sanitized_number: "+13125550111" }], email: null } }) });
    await enrichLead(c.id);
    const after = await db.company.findUniqueOrThrow({ where: { id: c.id }, include: { contacts: true } });
    check("Hunter first, then Apollo for the phone", f.calls.order[0] === "hunter:email-finder" && f.calls.apolloMatch.length === 1);
    check("contact row and company fields saved", after.contacts.length === 1 && after.contacts[0].email === "pat@leadco.example.com" && after.pocPhone === "(312) 555-0111" && after.phoneSource === "apollo" && !!after.hunterEnrichedAt && after.apolloLookupDone);
    const f2 = fakeProviders({});
    await enrichLead(c.id);
    check("re-click makes zero calls", f2.total() === 0);
  }

  check("no stray direct calls to Hunter or Apollo during the whole run", strayCalls === 0);
  globalThis.fetch = realFetch;
  setWaterfallIO({ http: null, sleep: null });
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
