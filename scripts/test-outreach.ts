/** Tests for the Step 04 logic: email structure rubric, grounded sources, demo dataset scoring/drafts, LinkedIn note.   npm run test:outreach */
import { analyzeEmail, splitBody } from "../lib/email-rubric";
import { buildSources, companyFacts, partTexts } from "../lib/outreach-sources";
import { composeLinkedInNote, LINKEDIN_LIMIT } from "../lib/linkedin-note";
import { buildDemoCompanies, composeDemoDraft, scoreFirm, type RawFirm } from "../lib/demo-legal";

let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail = "") => { if (ok) { passed++; console.log(`  ok   ${name}`); } else { failures.push(name); console.log(`  FAIL ${name}${detail ? "  -> " + detail : ""}`); } };

const FIRM: RawFirm = {
  name: "Acme & Rowe LLP", domain: "acmerowe.example", hq_city: "Austin", hq_state: "TX", hq_country: "US",
  offices: { count: 6, cities: ["Austin", "Dallas"], quote: "Our six offices serve clients across Texas.", url: "https://acmerowe.example/offices" },
  headcount: { attorneys: 210, total_staff: 480, quote: "More than 210 attorneys and 480 professionals.", url: "https://acmerowe.example/about" },
  revenue_usd_m: { value: 310, year: 2025, quote: "Gross revenue of $310 million in 2025.", url: "https://acmerowe.example/press/revenue" },
  tech_signals: [{ tool: "Clio", quote: "Experience with Clio Manage is a plus.", url: "https://acmerowe.example/careers/ops" }],
  marketing_team: { roles_seen: ["Chief Marketing Officer", "Marketing Coordinator"], quote: "Our marketing team supports partners.", url: "https://acmerowe.example/team" },
  growth_signals: [{ kind: "office_opening", headline: "Acme & Rowe opens new Nashville office", date: "2026-10-14", quote: "Acme & Rowe opens new Nashville office.", url: "https://acmerowe.example/news/nashville" }],
  leader: { name: "Dana Whitfield", title: "Managing Partner", quote: "Dana Whitfield, Managing Partner.", url: "https://acmerowe.example/leadership" },
  practice_areas: ["Litigation", "Real Estate"],
};

console.log("\n(1) Email structure rubric");
{
  const body = `Hi Dana,\n\nI came across this news: "Acme & Rowe opens new Nashville office". With six offices, Acme & Rowe is the kind of firm where client records often sit in separate systems, which makes cross-practice follow-up slow without a data engineer.\n\nSortment activates the client data already in your warehouse without SQL bottlenecks, and nothing goes out without partner sign-off.\n\nWould a 15-minute diagnostic conversation next week be useful?\n\nAlex`;
  const r = analyzeEmail(body, { company: "Acme & Rowe LLP", facts: ["Acme & Rowe opens new Nashville office", "6 offices"], competitors: ["TaxDome", "Karbon"] });
  check("all four parts found and ok", r.parts.every((p) => p.status === "ok"), JSON.stringify(r.parts.map((p) => [p.id, p.status])));
  check("hook is the first sentence, CTA the last", r.parts[0].excerpt!.includes("Nashville") && r.parts[3].excerpt!.includes("15-minute"));
  check("value part covers the governance sentence too", r.parts[2].excerpt!.includes("sign-off") && r.parts[2].excerpt!.includes("warehouse"));
  check("segments cover the whole body, in order", r.segments.map((s) => s.text).join("") === body);
  check("greeting and sign-off are not counted as sentences", splitBody(body).every((s) => !/^(Hi Dana|Alex)/.test(s.text)));
  check("no issues on a clean draft", r.issues.length === 0, r.issues.join("|"));

  const bad = analyzeEmail(`Hi Dana,\n\nI hope this finds you well. We are the best at everything and can leverage TaxDome data. Book a demo today!\n\nAlex`, { company: "Acme & Rowe LLP", facts: [], competitors: ["TaxDome"] });
  check("generic opener is flagged and no hook is accepted", bad.parts[0].status === "missing" && bad.issues.some((i) => /generic opener/i.test(i)));
  check("competitor name-drop is flagged", bad.issues.some((i) => /TaxDome/.test(i)));
  check("buzzword flagged", bad.issues.some((i) => /leverage/.test(i)));
  check("missing value and cta are reported", bad.parts[2].status === "missing" && bad.parts[3].status !== "ok");

  const noGov = analyzeEmail(`Hi Dana,\n\nAcme & Rowe opened a Nashville office. Many firms keep records in separate systems. Sortment activates the data in your warehouse.\n\nWould a 15-minute walkthrough help?\n\nAlex`, { company: "Acme & Rowe LLP", facts: ["Nashville"] });
  check("value without governance is 'weak'", noGov.parts[2].status === "weak");
  const long = analyzeEmail(`Hi Dana,\n\n${"Word ".repeat(130)}\n\nAlex`, { company: "Acme" });
  check("over 120 words is flagged", long.issues.some((i) => /120/.test(i)));
}

console.log("\n(2) Demo dataset: scoring and drafts from verified facts only");
{
  const s = scoreFirm(FIRM);
  check("eight criteria are scored", s.metrics.length === 8);
  check("score is the sum of the criteria and within 100", s.total === s.metrics.reduce((a, m) => a + m.points, 0) && s.total <= 100);
  check("watched tool (Clio) earns full tool points", s.metrics.find((m) => m.id === "legacy_tool_detected")!.points === 10);
  check("office opening earns full growth points", s.metrics.find((m) => m.id === "growth_or_ma_signal")!.points === 10);
  const bare = scoreFirm({ name: "Bare LLP", domain: "bare.example", hq_city: null, hq_state: null, hq_country: "US" });
  check("unknown facts get partial or zero points and say so", bare.metrics.find((m) => m.id === "revenue_in_range")!.reason.includes("not published") && bare.metrics.find((m) => m.id === "multi_location")!.points === 0);
  const d = composeDemoDraft(FIRM);
  const r = analyzeEmail(d.body, { company: FIRM.name, facts: [FIRM.growth_signals![0].headline, "6 offices"] });
  check("the demo draft follows all four steps", r.parts.every((p) => p.status === "ok"), JSON.stringify(r.parts.map((p) => [p.id, p.status])));
  check("the demo draft quotes the real headline and the real office count", d.body.includes("Acme & Rowe opens new Nashville office") && d.body.includes("six") === false && d.body.includes("6 offices"));
  check("the demo draft is under 120 words and names no competitor", r.words < 120 && !/taxdome|karbon|clio/i.test(d.body));
  const [c] = buildDemoCompanies([FIRM]);
  check("company record carries sources with quotes", !!c.demo && c.demo.sources.length >= 5 && c.demo.sources.every((x) => x.quote && x.url));
  check("contact is the leader from the leadership page, no invented email", c.contacts[0].name === "Dana Whitfield" && c.contacts[0].email === "");
  check("score and shortlist status agree with the threshold", (c.shortlistStatus === "shortlisted") === ((c.icpScore ?? 0) >= 70));

  console.log("\n(3) Grounded sources");
  const rb = analyzeEmail(c.draft!.body, { company: c.name, facts: companyFacts(c) });
  const src = buildSources(c, partTexts(rb.parts));
  check("every source has a title and a link", src.length > 0 && src.every((x) => x.title && x.url));
  check("sources are labelled as verified demo records", src.every((x) => x.label === "Verified demo dataset record"));
  const hook = src.find((x) => x.url?.includes("nashville"))!;
  check("the hook's source is listed first and marked as backing part 01", src[0].url === hook.url && hook.backs.includes(1), JSON.stringify(hook.backs));
  const live = buildSources({ ...c, demo: undefined, snapshots: [{ id: "1", url: "https://x.example/about", kind: "about", scrapedAt: "", locationCount: null, openRoles: null, excerpt: "Acme & Rowe has offices in Austin and Dallas. ".repeat(10) }], newsHook: "Oct 2026 - Opens Nashville office (https://x.example/news)", draft: { ...c.draft!, evidenceUrls: ["https://x.example/about"] }, grounded: { employee_count: { quote: "about 480 staff", sources: [{ title: "Directory", uri: "https://dir.example/acme" }] } } });
  check("live record: scraped page, news hook and Google-grounded fact each become a source", live.length === 3 && live.some((x) => x.label === "News item" && x.url === "https://x.example/news") && live.some((x) => x.label === "Found by Google Search"));
  check("live record: the page cited by the draft is marked used", live.find((x) => x.url === "https://x.example/about")!.usedByDraft === true);
  check("snippets are short", live.every((x) => x.quote.length <= 240));
}

console.log("\n(4) LinkedIn note");
{
  const [c] = buildDemoCompanies([FIRM]);
  const n = composeLinkedInNote(c);
  check("under the 300 character limit", n.length <= LINKEDIN_LIMIT, String(n.length));
  check("greets by first name and cites the real headline", n.startsWith("Hi Dana,") && n.includes("Nashville"));
  const none = composeLinkedInNote({ ...c, contacts: [], demo: undefined, newsHook: null, estimatedLocations: null });
  check("without facts it stays generic and short, with no invented claim", none.length <= LINKEDIN_LIMIT && !/offices|opened|expan/i.test(none.replace("multi-office firms", "")));
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) { console.log("Failed:\n - " + failures.join("\n - ")); process.exit(1); }
