/**
 * Market narrative tests: grounding rules, empty parts, validation of model output. Pure functions with throwaway in-memory data;
 * Gemini is mocked, the database is never touched.     npm run test:narrative
 */
import { DEFAULT_CRITERIA } from "../config/icp-rules";
import {
  NO_DATA, aiNarrative, ageText, buildInput, checkSentence, deterministicNarrative, hashInput, mentionedNames, promptData, sectorDef, servesSector,
  type AiOutput, type NarrativeInput, type RawCompetitor, type RawIcp, type RawWhitespace,
} from "../lib/market-narrative";

let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail = "") => { if (ok) { passed++; console.log(`  ok   ${name}`); } else { failures.push(name); console.log(`  FAIL ${name}${detail ? "  -> " + detail : ""}`); } };

const icp: RawIcp = {
  criteria: DEFAULT_CRITERIA,
  target_verticals: [
    { key: "legal", label: "Legal", industry_context_prompt: "Law firms keep client lists in Clio and email. Outreach stops after the matter closes." },
    { key: "accounting", label: "Accounting", industry_context_prompt: "Accounting firms keep clients per office in TaxDome and spreadsheets." },
    { key: "taxation", label: "Taxation", industry_context_prompt: "Tax firms go quiet after filing season." },
    { key: "compliance", label: "Compliance", industry_context_prompt: "Compliance services lose customers at intake." },
    { key: "other", label: "Other", industry_context_prompt: "Lifecycle outreach on existing data." },
  ],
};
const quote = (theme: string, source: string, n: number) => ({ quote: `Quote about ${theme} number ${n}`, source, source_url: `https://${source.toLowerCase()}.com/p/${theme}${n}`, theme });
const comps: RawCompetitor[] = [
  { name: "Lawmatics", category: "vertical_incumbent", analysisSource: "gemini", sectorsServed: ["Law Firms", "Legal Services"], pricingModelSummary: "Per-seat plans. Annual contracts.", reviewQuotes: [quote("pricing_overages", "G2", 1), quote("pricing_overages", "Capterra", 2), quote("steep_learning_curve", "Reddit", 3)] },
  { name: "Levitate", category: "vertical_incumbent", analysisSource: "gemini", sectorsServed: ["Accounting & CPA Firms", "Law Firms", "Insurance & Financial Advisors"], pricingModelSummary: "Quote based.", reviewQuotes: [] },
  { name: "Braze", category: "enterprise_martech", analysisSource: "gemini", sectorsServed: ["Consumer Tech", "Retail"], pricingModelSummary: "Enterprise contracts.", reviewQuotes: [quote("implementation_time", "G2", 4)] },
  { name: "Starter Co", category: "smb_email_crm", analysisSource: "starter", sectorsServed: ["Tax Preparers"], pricingModelSummary: "Cheap.", reviewQuotes: [] },
  { name: "Pending Co", category: "smb_email_crm", analysisSource: "pending", sectorsServed: ["Law Firms"], pricingModelSummary: null, reviewQuotes: [] },
];
const ws: RawWhitespace = {
  underservedSegments: [{ title: "Law firms on Clio data", detail: "Legal teams with no admin cannot run enterprise tools. Another sentence.", evidence_competitors: ["Lawmatics"] }, { title: "Lean teams", detail: "No ops staff.", evidence_competitors: ["Braze"] }],
  unmetProductGaps: [], pricingModelGaps: [],
  recommendedGtmWedges: [
    { title: "Beat Lawmatics at intake follow-up", detail: "Lawmatics is slow.", evidence_competitors: ["Lawmatics"] },
    { title: "Zero-migration pilot on Clio data", detail: "Lead with the data they already have.", evidence_competitors: [] },
  ],
  summary: "Stored summary.", source: "gemini",
};
const input = (id: string, c = comps, w: RawWhitespace | null = ws) => buildInput({ sector: sectorDef(id)!, icp, competitors: c, whitespace: w });

const main = async () => {
  console.log("sector matching");
  const legal = input("legal"), tax = input("tax_accounting"), adv = input("advisory");
  check("legal rivals are the ones tagged for law", legal.rivals.map((r) => r.name).join() === "Lawmatics,Levitate", legal.rivals.map((r) => r.name).join());
  check("pending profiles are never used", !legal.rivals.some((r) => r.name === "Pending Co"));
  check("tax rivals include a starter profile, flagged unverified", tax.rivals.some((r) => r.name === "Starter Co" && r.evidence === "starter") && tax.rivals.some((r) => r.name === "Levitate"));
  check("advisory matches financial advisors only", adv.rivals.map((r) => r.name).join() === "Levitate", adv.rivals.map((r) => r.name).join());
  check("an unrelated competitor does not serve legal", !servesSector(["Consumer Tech"], sectorDef("legal")!));
  check("ICP industries come from the sector's keys", legal.icp.industries.map((x) => x.key).join() === "legal" && tax.icp.industries.map((x) => x.key).join() === "accounting,taxation" && adv.icp.industries.map((x) => x.key).join() === "compliance,other");
  check("ICP rules are formatted from live criteria", legal.icp.headcount === "50 to 2,500 employees" && legal.icp.revenue === "over $20M in revenue");

  console.log("weaknesses come only from stored review quotes");
  const lm = legal.rivals.find((r) => r.name === "Lawmatics")!;
  check("quotes are grouped by theme with their sources", lm.weaknesses[0].theme === "pricing_overages" && lm.weaknesses[0].count === 2 && lm.weaknesses[0].sources.map((s) => s.label).join() === "G2,Capterra");
  const noQuotes = input("legal", comps.map((c) => ({ ...c, reviewQuotes: [] })));
  const weak = deterministicNarrative(noQuotes).parts.find((p) => p.id === "weaknesses")!;
  check("no stored quotes -> weaknesses part says no analysed data yet, with how to get it", weak.empty && weak.sentences[0].startsWith(NO_DATA) && !!weak.howTo);
  const stripped = input("legal", [{ ...comps[0], reviewQuotes: [{ quote: "x", source: "G2", source_url: "", theme: "shelfware" }, { quote: "no theme", source: "G2", source_url: "https://g2.com/a", theme: "" }] }]);
  check("quotes without a source link or theme are ignored", stripped.rivals[0].weaknesses.length === 0);
  const asPoints = input("legal", [{ ...comps[0], reviewQuotes: [] }]);
  check("stored weak points without a review quote are not used as weaknesses", asPoints.rivals[0].weaknesses.length === 0);

  console.log("deterministic summary");
  const det = deterministicNarrative(legal);
  check("four parts in order", det.parts.map((p) => p.id).join() === "sector,rivals,weaknesses,whitespace" && det.mode === "summary");
  check("every filled part lists what it is based on", det.parts.filter((p) => !p.empty).every((p) => p.basedOn.length > 0));
  const wk = det.parts[2];
  check("weakness sentence names the rival and its source, based-on links the sources", wk.sentences.some((s) => s.includes("Lawmatics") && s.includes("G2")) && wk.basedOn.every((b) => !!b.url));
  const wsPart = det.parts[3];
  check("wedge skips a stored wedge that names a competitor", !!wsPart.wedge && !mentionedNames(wsPart.wedge, legal.trackedNames).length && wsPart.wedge.includes("Zero-migration"), String(wsPart.wedge));
  const allText = det.parts.flatMap((p) => p.sentences).join(" ");
  const inputText = JSON.stringify(promptData(legal));
  check("no number appears that is not in the input", (allText.match(/\d[\d,.]*/g) ?? []).every((n) => inputText.includes(n.replace(/[.,]+$/, ""))));
  const none = deterministicNarrative(input("legal", [], null));
  check("no competitors and no whitespace -> parts 2-4 are empty, part 1 still works", none.parts.slice(1).every((p) => p.empty && p.sentences[0].startsWith(NO_DATA) && !!p.howTo) && !none.parts[0].empty);
  const noIcpIndustry = buildInput({ sector: sectorDef("legal")!, icp: { ...icp, target_verticals: icp.target_verticals.filter((v) => v.key !== "legal") }, competitors: comps, whitespace: ws });
  check("sector with no ICP industry -> part 1 says no analysed data yet", deterministicNarrative(noIcpIndustry).parts[0].empty);
  const wsNone = input("legal", comps, { ...ws, source: "none", underservedSegments: [], recommendedGtmWedges: [] });
  check("whitespace source 'none' is treated as no data", wsNone.whitespace === null && deterministicNarrative(wsNone).parts[3].empty);
  const wide = input("advisory", [comps[1]], ws);
  check("whitespace not tagged for the sector is labelled market-wide", wide.whitespace?.marketWide === true && deterministicNarrative(wide).parts[3].basedOn.some((b) => b.label.includes("Market-wide")));
  const starterWs = deterministicNarrative(input("legal", comps, { ...ws, source: "starter" }));
  check("starter whitespace is labelled unverified", starterWs.parts[3].basedOn[0].label.includes("unverified"));

  console.log("model output validation");
  const good: AiOutput = {
    sector_narrative: [{ text: "Firms with 50 to 2,500 employees in Legal keep client lists in Clio and email.", competitors_mentioned: [] }, { text: "Outreach stops after the matter closes.", competitors_mentioned: [] }],
    rival_landscape: [{ text: "Lawmatics and Levitate both serve Legal firms.", competitors_mentioned: ["Lawmatics", "Levitate"] }],
    rival_weaknesses: [{ text: "Reviewers of Lawmatics mention pricing overages and contracts on G2 and Capterra.", competitors_mentioned: ["Lawmatics"] }],
    whitespace: [{ text: "Legal teams without admin staff are underserved.", competitors_mentioned: [] }],
    wedge: { text: "Start with a zero-migration pilot on the Clio data firms already have.", competitors_mentioned: [] },
  };
  let seenPrompt = "";
  const okRun = await aiNarrative(legal, async (a) => { seenPrompt = a.prompt; return good; });
  check("grounded output is accepted as ai mode", okRun.narrative.mode === "ai" && okRun.dropped.length === 0 && okRun.narrative.parts[0].sentences.length === 2, JSON.stringify(okRun.dropped));
  check("the model's wedge is used", okRun.narrative.parts[3].wedge?.startsWith("Start with a zero-migration pilot") === true);
  check("the prompt holds only supplied facts (no unrelated competitor names)", !seenPrompt.includes("Braze") && !seenPrompt.includes("Starter Co") && seenPrompt.includes("Lawmatics"));
  check("based-on lists are computed, not model-written", okRun.narrative.parts[1].basedOn.length > 0 && okRun.narrative.parts[1].basedOn[0].label.includes("2 stored competitor"));

  const hay = JSON.stringify(promptData(legal)).toLowerCase();
  const ctx = { allowed: ["Lawmatics", "Levitate", "Clio"], trackedNames: legal.trackedNames, haystack: hay, vocab: new Set(hay.match(/[a-z0-9&][a-z0-9&'.-]*/g)), numbers: new Set(["50", "2500", "20", "2", "4", "1"]) };
  check("a declared competitor that is not in the input is rejected", !!checkSentence({ text: "Marketo is the main rival here.", competitors_mentioned: ["Marketo"] }, ctx));
  check("an undeclared competitor that is tracked but not in the input is rejected", !!checkSentence({ text: "Braze also sells to these firms.", competitors_mentioned: [] }, ctx));
  check("an invented proper noun is rejected", !!checkSentence({ text: "Firms also use Zorbix for intake follow-up.", competitors_mentioned: [] }, ctx));
  check("a statistic not in the input is rejected", /73/.test(checkSentence({ text: "Churn falls 73% after a reactivation campaign.", competitors_mentioned: [] }, ctx) ?? ""));
  check("a number that is in the input is accepted", checkSentence({ text: "The firms have 50 to 2,500 employees.", competitors_mentioned: [] }, ctx) === null);

  const bad: AiOutput = {
    sector_narrative: [{ text: "Legal firms are adopting Zorbix at a 40% rate.", competitors_mentioned: [] }, { text: "Outreach stops after the matter closes.", competitors_mentioned: [] }],
    rival_landscape: [{ text: "Marketo also serves Legal firms.", competitors_mentioned: ["Marketo"] }],
    rival_weaknesses: [{ text: "Braze reviewers complain about implementation time.", competitors_mentioned: ["Braze"] }],
    whitespace: [{ text: "Legal teams without admin staff are underserved.", competitors_mentioned: [] }],
    wedge: { text: "Beat Lawmatics on intake follow-up.", competitors_mentioned: ["Lawmatics"] },
  };
  const badRun = await aiNarrative(legal, async () => bad);
  const [p1, p2, p3, p4] = badRun.narrative.parts;
  const d = deterministicNarrative(legal);
  check("bad sentences are dropped, good ones kept", p1.sentences.length === 1 && p1.sentences[0].startsWith("Outreach stops"), p1.sentences.join("|"));
  check("a part whose sentences all fail falls back to the deterministic text", p2.sentences.join(" ") === d.parts[1].sentences.join(" ") && p3.sentences.join(" ") === d.parts[2].sentences.join(" "));
  check("a wedge that names a competitor is replaced by the stored competitor-free wedge", !!p4.wedge && !mentionedNames(p4.wedge, legal.trackedNames).length && p4.wedge.includes("Zero-migration"), String(p4.wedge));
  check("dropped sentences are reported", badRun.dropped.length >= 4 && !!badRun.narrative.note);
  const sneaky = await aiNarrative(legal, async () => ({ ...good, wedge: { text: "Win where Braze cannot reach firms.", competitors_mentioned: [] } }));
  check("an undeclared competitor in the wedge is still caught", !mentionedNames(sneaky.narrative.parts[3].wedge ?? "", legal.trackedNames).length);

  const fill = await aiNarrative(input("legal", [], null), async () => good);
  check("a part with no stored data stays empty even if the model writes something", fill.narrative.parts.slice(1).every((p) => p.empty && p.sentences[0].startsWith(NO_DATA)));
  const allBad = await aiNarrative(legal, async () => ({ sector_narrative: [{ text: "Zorbix leads.", competitors_mentioned: [] }] }));
  check("nothing valid from the model -> plain summary, not blank", allBad.narrative.mode === "summary" && allBad.narrative.parts.every((p) => p.sentences.length > 0));
  const thrown = await aiNarrative(legal, async () => { throw new Error("quota exceeded"); });
  check("a model failure falls back to the plain summary with a note", thrown.narrative.mode === "summary" && /quota exceeded/.test(thrown.narrative.note ?? ""));

  console.log("helpers");
  const a: NarrativeInput = legal;
  check("hashInput is stable and changes with the data", hashInput(a) === hashInput(JSON.parse(JSON.stringify(a))) && hashInput(a) !== hashInput(tax));
  check("mentionedNames matches brand words, not generic ones", mentionedNames("We like hubspot a lot", ["HubSpot Marketing Hub Enterprise"]).length === 1 && mentionedNames("the marketing hub is fine", ["HubSpot Marketing Hub Enterprise"]).length === 0);
  const now = Date.now();
  check("ageText", ageText(new Date(now - 5 * 60_000), now) === "5 min ago" && ageText(new Date(now - 3 * 3_600_000), now) === "3 hours ago" && ageText(null) === "never");

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) { console.log("Failed: " + failures.join("; ")); process.exit(1); }
};
main().catch((e) => { console.error(e); process.exit(1); });
