/**
 * Event priority tests (pure functions only: no database, no network).
 *
 *   npm run test:events
 */
import { demoFitScore, priorityOf, topRecommended, usStateCode, whyLine, type DemoEventRecord, type PriorityEvent } from "../lib/event-priority";

let passed = 0;
const failures: string[] = [];
function check(name: string, ok: boolean, detail = "") {
  if (ok) { passed++; console.log(`  ok   ${name}`); } else { failures.push(name); console.log(`  FAIL ${name}${detail ? "  -> " + detail : ""}`); }
}

const NOW = new Date("2026-06-01T12:00:00Z");
const ctx = { now: NOW };
const inDays = (n: number) => new Date(NOW.getTime() + n * 86_400_000).toISOString();
const ev = (o: Partial<PriorityEvent> & { id?: string; status?: string }): PriorityEvent & { id: string; status?: string } => ({
  id: "x", title: "Test event", eventType: "regional_seminar", startDate: inDays(30), endDate: null, city: "Chicago", state: "IL", isVirtual: false,
  icpFitScore: 80, targetPersonas: "Legal Ops", recommendedPlay: "Book a meeting", competitorsPresent: [], ...o,
});

// FIXTURE: demo-style records, kept here only (never written into lib/demo).
const FIXTURE: DemoEventRecord[] = [
  { title: "Legal Ops Summit", organizer: "CLOC", city: "Las Vegas", state: "NV", isVirtual: false, startDate: inDays(60), eventType: "flagship_conference", registrationUrl: "https://example.com/r", sourceUrl: "https://example.com/s", targetPersonas: ["Legal Operations", "Marketing"], evidence: { quote: "Annual summit.", url: "https://example.com/e" } },
  { title: "Flagship, no matching persona", organizer: "Bar", city: "Austin", state: "TX", isVirtual: false, startDate: inDays(90), eventType: "flagship_conference", registrationUrl: "https://example.com/r", sourceUrl: "https://example.com/s", targetPersonas: ["Judges"] },
  { title: "Regional marketing day", organizer: "Local bar", city: "Denver", state: "CO", isVirtual: false, startDate: inDays(40), eventType: "regional_seminar", registrationUrl: "https://example.com/r", sourceUrl: "https://example.com/s", targetPersonas: ["Marketing Director", "Business Development"] },
  { title: "Ethics CLE", organizer: "State bar", city: "Boston", state: "MA", isVirtual: false, startDate: inDays(20), eventType: "cle", registrationUrl: "https://example.com/r", sourceUrl: "https://example.com/s", targetPersonas: ["Partners"] },
  { title: "Webinar", organizer: "Journal", city: "", state: "", isVirtual: true, startDate: inDays(10), eventType: "webinar", registrationUrl: "https://example.com/r", sourceUrl: "https://example.com/s", targetPersonas: ["Marketing"] },
];

console.log("State parsing");
check("TX and Texas are US", usStateCode("TX") === "TX" && usStateCode("texas") === "TX");
check("Washington, D.C. is DC", usStateCode("Washington, D.C.") === "DC");
check("Ontario and empty are not US", usStateCode("ON") === null && usStateCode("Ontario") === null && usStateCode("") === null);

console.log("Priority rules");
check("P1: in-person US, score 75, within 120 days", priorityOf(ev({ icpFitScore: 75, startDate: inDays(100) }), ctx) === "P1");
check("P1: flagship with score 65 within 120 days", priorityOf(ev({ eventType: "flagship_conference", icpFitScore: 65 }), ctx) === "P1");
check("P2: non-flagship with score 65 even when soon (below 75)", priorityOf(ev({ icpFitScore: 65 }), ctx) === "P2");
check("P2: P1-quality but 200 days out", priorityOf(ev({ icpFitScore: 90, startDate: inDays(200) }), ctx) === "P2");
check("P1: P1-quality, 200 days out, but in a hot pipeline state", priorityOf(ev({ icpFitScore: 90, startDate: inDays(200), state: "Illinois" }), { now: NOW, hotStates: ["il"] }) === "P1");
check("P2: score 50 and 74 in-person US", priorityOf(ev({ icpFitScore: 50 }), ctx) === "P2" && priorityOf(ev({ icpFitScore: 74 }), ctx) === "P2");
check("P3: score 49", priorityOf(ev({ icpFitScore: 49 }), ctx) === "P3");
check("P3: virtual even with score 95", priorityOf(ev({ isVirtual: true, icpFitScore: 95 }), ctx) === "P3");
check("P3: non-US in-person", priorityOf(ev({ city: "Toronto", state: "ON", icpFitScore: 95 }), ctx) === "P3");
check("P3: location with no state", priorityOf(ev({ state: "", icpFitScore: 95 }), ctx) === "P3");
check("P3: event already over", priorityOf(ev({ startDate: inDays(-10), endDate: inDays(-8) }), ctx) === "P3");
check("P1: event running today still counts", priorityOf(ev({ startDate: inDays(-1), endDate: inDays(1) }), ctx) === "P1");

console.log("topRecommended");
const pool = [
  ev({ id: "a", icpFitScore: 80, startDate: inDays(50), title: "A" }),
  ev({ id: "b", icpFitScore: 90, startDate: inDays(80), title: "B" }),
  ev({ id: "c", icpFitScore: 90, startDate: inDays(20), title: "C" }),
  ev({ id: "d", icpFitScore: 99, startDate: inDays(300), title: "D" }), // P2 (far out), must rank below every P1
  ev({ id: "e", icpFitScore: 99, isVirtual: true, title: "E" }), // P3, excluded
  ev({ id: "f", icpFitScore: 95, startDate: inDays(10), title: "F", status: "dismissed" }), // dismissed, excluded
];
const top = topRecommended(pool, 3, ctx);
check("returns 3", top.length === 3);
check("order: P1 by score, then soonest, then P1 lower score", top.map((r) => r.event.id).join("") === "cba", top.map((r) => r.event.id).join(""));
check("P1 before higher-scored P2", topRecommended(pool, 4, ctx)[3].event.id === "d");
check("never recommends virtual or dismissed", !topRecommended(pool, 10, ctx).some((r) => r.event.id === "e" || r.event.id === "f"));
check("empty input gives empty list", topRecommended([], 3, ctx).length === 0);
check("n limits the list", topRecommended(pool, 1, ctx).length === 1);

console.log("Why line");
const why = whyLine(ev({ competitorsPresent: ["Acme"], targetPersonas: "Legal Ops, Marketing" }), ctx);
check("one sentence ending in a period", why.endsWith(".") && !why.slice(0, -1).includes(". "), why);
check("mentions city, state, score, personas, play, competitor", ["Chicago, IL", "80", "Legal Ops", "Book a meeting", "Acme"].every((s) => why.includes(s)), why);
const bare = whyLine(ev({ targetPersonas: "", recommendedPlay: "", competitorsPresent: [] }), ctx);
check("omits what the event does not have", !bare.includes("aimed at") && !bare.includes("suggested play") && !bare.includes("also listed"), bare);
check("every recommendation carries a why", top.every((r) => r.why.length > 20));

console.log("Demo fit scores (fixture)");
const scores = FIXTURE.map((r) => demoFitScore(r.eventType, r.targetPersonas, r.isVirtual));
check("flagship in-person with matching personas is 80-90", scores[0] >= 80 && scores[0] <= 90, String(scores[0]));
check("flagship without matching personas is 80", scores[1] === 80, String(scores[1]));
check("regional in-person is 65-75", scores[2] >= 65 && scores[2] <= 75, String(scores[2]));
check("CLE is 55-60", scores[3] >= 55 && scores[3] <= 60, String(scores[3]));
check("webinar is 40", scores[4] === 40, String(scores[4]));
check("deterministic", demoFitScore("flagship_conference", ["Legal Operations"], false) === demoFitScore("flagship_conference", ["Legal Operations"], false));
const asEvents = FIXTURE.map((r, i) => ({ ...r, id: String(i), targetPersonas: (r.targetPersonas as string[]).join(", "), icpFitScore: scores[i], recommendedPlay: "", competitorsPresent: [] as string[] }));
const picks = topRecommended(asEvents, 3, ctx).map((r) => r.event.title);
check("fixture top 3 = summit, flagship, regional (CLE and webinar are not top 3)", picks.join("|") === "Legal Ops Summit|Flagship, no matching persona|Regional marketing day", picks.join("|"));
check("fixture webinar is P3", priorityOf(asEvents[4], ctx) === "P3");

console.log(failures.length ? `\n${failures.length} FAILED, ${passed} passed` : `\nAll ${passed} checks passed`);
process.exit(failures.length ? 1 : 0);
