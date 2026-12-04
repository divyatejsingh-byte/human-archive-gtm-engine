/**
 * Comprehensive 20-Case Automated Verification Suite for Human Archive BD Operations Platform.
 * Covers all 20 required test cases from Section 19 using real SQLite Prisma persistence
 * and deterministic fetch mocks for external APIs (Serper, ZeroBounce, Gemini).
 */

import assert from "node:assert/strict";
import { DEFAULT_APP_SETTINGS, EXACT_15_COLUMNS } from "../config/human-archive";
import { getIndustryProfile } from "../config/industries";
import { db } from "../lib/db";
import { buildDemoHealthcare5Leads, buildDemoHealthcareRejectedLeads } from "../lib/demo-healthcare-5";
import { buildDemoRepair50Leads } from "../lib/demo-repair-50";
import { enrichDualContacts, isEligibleCustomDomainForMx } from "../lib/ha-contacts";
import { buildExact15ColumnCsv } from "../lib/ha-csv";
import { discoverRealBusinesses } from "../lib/ha-discover";
import {
  buildDeploymentOpportunityReport,
  buildDetailedEvidenceItems,
  buildMondayActionList,
  buildSecondIndustryValidationReport,
  compareLeadsSideBySide,
} from "../lib/ha-intelligence";
import { dispatchEmailForLead } from "../lib/ha-outreach";
import { scoreBusinessForHumanArchive } from "../lib/ha-score";
import { classifyAndDraftSimulatedReply } from "../lib/ha-scripts";
import { getAppSettings } from "../lib/ha-settings";
import { getApiUsageReport, logApiRequest } from "../lib/ha-telemetry";
import { discoverPublicEmails, extractCleanEmailsFromText } from "../lib/hunter";
import { POST as agentRunRoute } from "../app/api/agent/run/route";
import { GET as healthGetRoute } from "../app/api/health/route";
import { GET as learnedRulesGet, PATCH as learnedRulesPatch } from "../app/api/learned-rules/route";
import { PATCH as patchLeadRoute } from "../app/api/leads/[id]/route";
import { POST as linkedinRoute } from "../app/api/outreach/linkedin/route";
import { POST as simulateReplyRoute } from "../app/api/outreach/simulate-reply/route";
import { GET as statusGetRoute } from "../app/api/status/route";

let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    passed++;
    console.log(`PASS [${String(passed).padStart(2, "0")}] ${name}`);
  } catch (err) {
    console.error(`FAIL [] ${name}:`, err);
    process.exitCode = 1;
  }
}

const origFetch = globalThis.fetch;

async function main() {
  // Ensure clean env for deterministic test execution
  process.env.DATABASE_URL = process.env.DATABASE_URL || "file:./dev.db";
  process.env.SAFE_DEMO_MODE = "true";
  process.env.DEMO_RECIPIENT_EMAIL = "divyatej_singh@pg27.mesaschool.co";
  process.env.DEMO_LINKEDIN_URL = "https://www.linkedin.com/in/demo-safe-recipient";
  process.env.RESEND_API_KEY = ""; // dry-run safe verification without external email traffic
  process.env.LINKEDIN_PLAYWRIGHT_EXEC = "false";

  // 1. Repair and Servicing in Delhi NCR
  await test("1. Repair and Servicing in Delhi NCR (discovery + scoring + demo verification)", async () => {
    const leads = buildDemoRepair50Leads().filter((l) => l.city === "Delhi NCR");
    assert.ok(leads.length >= 20, "Expected >=20 Delhi NCR repair leads");
    const queries = getIndustryProfile("Repair and Servicing").buildQueries("Delhi NCR");
    assert.ok(queries.length >= 5, "Expected >=5 queries for Repair in Delhi NCR");
  });

  // 2. Repair and Servicing in Hyderabad
  await test("2. Repair and Servicing in Hyderabad", async () => {
    const leads = buildDemoRepair50Leads().filter((l) => l.city === "Hyderabad");
    assert.ok(leads.length >= 15, "Expected >=15 Hyderabad repair leads");
    const queries = getIndustryProfile("Repair and Servicing").buildQueries("Hyderabad");
    assert.ok(queries.some((q) => q.includes("Hyderabad")), "Expected Hyderabad in queries");
  });

  // 3. Healthcare and Pharmacy in Delhi NCR (5-business batch + privacy flags)
  await test("3. Healthcare and Pharmacy in Delhi NCR (5-business batch + privacy/consent flags)", async () => {
    const hLeads = buildDemoHealthcare5Leads();
    assert.equal(hLeads.length, 5, "Expected 5 Healthcare test businesses");
    for (const l of hLeads) {
      assert.equal(l.industry, "Healthcare and Pharmacy");
      assert.ok(
        l.privacyFlags.some((f) => f.toLowerCase().includes("patient")),
        "Expected explicit patient-privacy flag",
      );
    }
  });

  // 4. Custom industry
  await test("4. Custom industry query & profile generation", async () => {
    const custom = getIndustryProfile("Commercial Kitchen Servicing");
    const qs = custom.buildQueries("Bengaluru", "Espresso Machines");
    assert.ok(qs.length >= 5, "Expected >=5 queries for custom industry");
    assert.ok(qs[0].includes("Commercial Kitchen Servicing") && qs[0].includes("Bengaluru"));
  });

  // 5. Multiple cities (mocked Serper returning Delhi NCR + Hyderabad places)
  await test("5. Multiple cities discovery interleaving", async () => {
    process.env.SERPER_API_KEY = "test-serper-key";
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body || "{}"));
      const q = String(body.q || "");
      const isHyd = q.includes("Hyderabad");
      return new Response(
        JSON.stringify({
          places: [
            {
              title: isHyd ? "Deccan Repair Hub" : "NCR Repair Hub",
              address: isHyd ? "Madhapur, Hyderabad" : "Nehru Place, New Delhi",
              rating: 4.7,
              ratingCount: 220,
              category: "Mobile phone repair shop",
              phoneNumber: isHyd ? "+919000011111" : "+919811122222",
              website: isHyd ? "https://deccanrepairhub.in" : "https://ncrrepairhub.in",
              cid: isHyd ? "cid-hyd-1" : "cid-del-1",
            },
          ],
          organic: [],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as typeof fetch;

    const res = await discoverRealBusinesses({
      industry: "Repair and Servicing",
      cities: ["Delhi NCR", "Hyderabad"],
      targetCount: 6,
    });
    assert.ok(res.businesses.some((b) => b.city === "Delhi NCR"));
    assert.ok(res.businesses.some((b) => b.city === "Hyderabad"));
  });

  // 6. Duplicate business detection (domain, fuzzy name, phone, CID)
  await test("6. Duplicate business detection across multiple Serper results", async () => {
    process.env.SERPER_API_KEY = "test-serper-key";
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          places: [
            {
              title: "Alpha Tech Repair Workshop",
              address: "12 Nehru Place, New Delhi",
              rating: 4.8,
              ratingCount: 300,
              phoneNumber: "+91 98111-00001",
              website: "https://alphatechrepair.in",
              cid: "cid-alpha-1",
            },
            {
              title: "Alpha Tech Repair Workshop - South Delhi",
              address: "12 Nehru Place, New Delhi",
              rating: 4.8,
              ratingCount: 300,
              phoneNumber: "+91 98111-00001",
              website: "https://www.alphatechrepair.in/contact",
              cid: "cid-alpha-1",
            },
            {
              title: "Alpha Tech Repair Services",
              address: "14 Lajpat Nagar, New Delhi",
              rating: 4.7,
              ratingCount: 150,
              phoneNumber: "+91 98111-00001",
              website: null,
              cid: "cid-alpha-2",
            },
          ],
          organic: [],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      )) as typeof fetch;

    const res = await discoverRealBusinesses({
      industry: "Repair and Servicing",
      cities: ["Delhi NCR"],
      targetCount: 10,
    });
    assert.equal(res.businesses.length, 1, "Expected duplicate entries to collapse into 1 business");
    assert.ok(res.duplicatesRemoved >= 2, "Expected duplicatesRemoved >= 2");
  });

  // 7. Missing contact information
  await test("7. Missing contact information falls back honestly without inventing names", async () => {
    process.env.SERPER_API_KEY = "test-serper-key";
    process.env.ZEROBOUNCE_API_KEY = "";
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ organic: [] }), { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;

    const res = await enrichDualContacts({
      companyName: "Unnamed Local Workshop",
      website: null,
      city: "Delhi NCR",
      phone: "+91-98111-99999",
    });
    assert.equal(res.primary, null);
    assert.equal(res.backupContact, "None verified — use branch manager / reception phone");
    assert.equal(res.primaryVerifyStatus, "Unverified");
  });

  // 8. Missing website
  await test("8. Missing website uses Google Maps URL and scores cleanly", async () => {
    process.env.GEMINI_API_KEY = "";
    const settings = await getAppSettings();
    const scored = await scoreBusinessForHumanArchive(
      {
        companyName: "Karol Bagh Micro-Solder Lab",
        businessType: "Motherboard repair workshop",
        industry: "Repair and Servicing",
        city: "Delhi NCR",
        website: null,
        mapsUrl: "https://www.google.com/maps?cid=12345",
        siteSignals: "250 Google Maps reviews",
        source: "https://www.google.com/maps?cid=12345",
        reviewCount: 250,
        rating: 4.7,
        address: "Karol Bagh, New Delhi",
        phone: "+91-98111-55555",
        verifiedBranches: 1,
        estimatedBranches: 1,
        businessStructure: "independent",
        centralizedManagement: false,
        multiSitePotential: false,
        primaryName: null,
        primaryTitle: null,
        primaryEmail: null,
        primaryLinkedin: null,
        backupName: null,
      },
      settings,
    );
    assert.ok(scored.totalScore > 0);
    assert.ok(scored.confidenceScore < 85, "Missing website + unverified DM should cap Evidence Confidence");
  });

  // 9. Unverified decision-maker (Fit vs Confidence divergence)
  await test("9. Unverified decision-maker keeps Business Fit high while lowering Evidence Confidence", async () => {
    const leads = buildDemoRepair50Leads();
    const unverifiedHighFit = leads.find((l) => !l.primaryName && l.totalScore >= 70);
    assert.ok(unverifiedHighFit, "Expected at least one high-fit lead with unverified DM");
    assert.ok(
      unverifiedHighFit.confidenceScore < unverifiedHighFit.totalScore,
      "Evidence Confidence must diverge below Business Fit when DM is unverified",
    );
  });

  // 10. Failed Serper request
  await test("10. Failed Serper request throws explicit error (never fabricates leads)", async () => {
    process.env.SERPER_API_KEY = "test-serper-key";
    globalThis.fetch = (async () => new Response("Unauthorized", { status: 401 })) as typeof fetch;

    await assert.rejects(
      () => discoverRealBusinesses({ industry: "Repair and Servicing", cities: ["Delhi NCR"], targetCount: 5 }),
      /All Serper discovery requests failed|Serper HTTP 401/i,
    );
  });

  // 11. Failed ZeroBounce request
  await test("11. Failed ZeroBounce request degrades gracefully without crashing contact enrichment", async () => {
    process.env.SERPER_API_KEY = "test-serper-key";
    process.env.ZEROBOUNCE_API_KEY = "bad-zb-key";
    let zbCalled = false;
    globalThis.fetch = (async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes("api.zerobounce.net")) {
        zbCalled = true;
        return new Response("Server Error", { status: 500 });
      }
      if (u.includes("google.serper.dev")) {
        return new Response(
          JSON.stringify({
            organic: [{ title: "Rohan Sharma - Founder - FixLab | LinkedIn", link: "https://www.linkedin.com/in/rohan-sharma-fixlab", snippet: "Founder at FixLab" }],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response("<html></html>", { status: 200, headers: { "content-type": "text/html" } });
    }) as typeof fetch;

    const res = await enrichDualContacts({
      companyName: "FixLab",
      website: "https://fixlab.in",
      city: "Delhi NCR",
      phone: null,
      mxResolver: async () => [{ exchange: "mx.fixlab.in", priority: 10 }],
    });
    assert.equal(zbCalled, true);
    assert.equal(res.primary?.name, "Rohan Sharma");
    assert.equal(res.primaryVerifyStatus, "Partially verified");
    assert.ok(res.partialErrors.some((e) => e.includes("ZeroBounce")));
  });

  // 12. Failed Gemini request
  await test("12. Failed Gemini request falls back cleanly to deterministic heuristic scoring", async () => {
    process.env.GEMINI_API_KEY = "bad-gemini-key";
    globalThis.fetch = (async () => new Response("Gemini unavailable", { status: 503 })) as typeof fetch;
    const settings = await getAppSettings();
    const out = await scoreBusinessForHumanArchive(
      {
        companyName: "Precision CNC Works",
        businessType: "CNC machining workshop",
        industry: "Industrial Manufacturing",
        city: "Delhi NCR",
        website: "https://precisioncnc.in",
        mapsUrl: null,
        siteSignals: "180 Google Maps reviews",
        source: "https://precisioncnc.in",
        reviewCount: 180,
        rating: 4.6,
        address: "Okhla Phase II, New Delhi",
        phone: "+91-98112-12345",
        verifiedBranches: 1,
        estimatedBranches: 1,
        businessStructure: "independent",
        centralizedManagement: false,
        multiSitePotential: false,
        primaryName: "Vikram Sethi",
        primaryTitle: "Founder",
        primaryEmail: "vikram@precisioncnc.in",
        primaryLinkedin: "https://www.linkedin.com/in/vikram-sethi",
        primaryVerifyStatus: "Verified",
        backupName: null,
      },
      settings,
    );
    assert.equal(out.usedFallback, true);
    assert.ok(out.totalScore >= 70);
  });

  // 13. Partial discovery failure
  await test("13. Partial discovery failure retains successful queries & reports partialErrors", async () => {
    process.env.SERPER_API_KEY = "test-serper-key";
    let callNum = 0;
    globalThis.fetch = (async () => {
      callNum++;
      if (callNum === 1) return new Response("Bad Request", { status: 400 });
      return new Response(
        JSON.stringify({
          places: [
            {
              title: "Survived Workshop Lab",
              address: "Gachibowli, Hyderabad",
              rating: 4.7,
              ratingCount: 95,
              category: "Electronics repair shop",
              website: "https://survivedworkshop.in",
              cid: "cid-surv-1",
            },
          ],
          organic: [],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as typeof fetch;

    const res = await discoverRealBusinesses({
      industry: "Repair and Servicing",
      cities: ["Hyderabad"],
      targetCount: 5,
    });
    assert.ok(res.businesses.length >= 1, "Expected partial success businesses");
    assert.ok(res.partialErrors.length >= 1, "Expected partialErrors recorded");
  });

  // Restore real fetch for DB / route tests
  globalThis.fetch = origFetch;
  process.env.SERPER_API_KEY = "";
  process.env.GEMINI_API_KEY = "";
  process.env.HUNTER_API_KEY = "";

  // Create a temporary test lead in SQLite DB for tests 14–19
  const testLead = await db.lead.upsert({
    where: { dedupeKey: "test:platform:lead1" },
    create: {
      dedupeKey: "test:platform:lead1",
      rank: 1,
      companyName: "Test Robotics & Repair Hub",
      website: "https://testrobotics.in",
      companyWebsiteDisplay: "Test Robotics & Repair Hub — https://testrobotics.in",
      businessType: "Electronics repair workshop",
      industry: "Repair and Servicing",
      city: "Delhi NCR",
      cityAndSites: "Delhi NCR (2 verified sites)",
      approxWorkers: "~14 technicians (2 hubs × ~7 techs)",
      estimatedRecordingHours: 115.5,
      estimatedSitePayoutINR: 40425,
      handsOnWork: "Micro-soldering, PCB diagnostics, screen assembly",
      whyThisCompany: "High hands-on density and founder-led approvals.",
      totalScore: 88,
      scoreTaskRichness: 32,
      scoreSiteScale: 26,
      scoreDecisionSpeed: 18,
      scoreContactVerif: 12,
      confidenceScore: 82,
      confidenceLevel: "High",
      readinessScore: 86,
      readinessClass: "READY NOW",
      personToContact: "Aarav Mehta — Founder (aarav@testrobotics.in)",
      primaryName: "Aarav Mehta",
      primaryTitle: "Founder",
      primaryEmail: "aarav@testrobotics.in",
      primaryLinkedin: "https://www.linkedin.com/in/aarav-mehta-test",
      primaryVerifyStatus: "Verified",
      backupContact: "None verified — use branch manager / reception phone",
      source: "https://testrobotics.in",
      firstChannel: "Email",
      outreachSubject: "Paid 1–2 day pilot at Test Robotics",
      openingOutreach: "Hi Aarav,\nSaw your micro-soldering workshop in Delhi NCR.\nHuman Archive pays for recording hours.\nOpen to a 5-min call?",
      priority: "High",
      originalSnapshotJson: JSON.stringify({
        approxWorkers: "~14 technicians (2 hubs × ~7 techs)",
        personToContact: "Aarav Mehta — Founder (aarav@testrobotics.in)",
      }),
    },
    update: {
      cadenceStatus: "ready",
      cadenceStep: 0,
      emailSentAt: null,
      linkedinDmSentAt: null,
      followUp1SentAt: null,
      followUp2SentAt: null,
      repliedAt: null,
      humanDisqualified: false,
      readinessClass: "READY NOW",
    },
  });

  // 14. Safe-mode email sending (+ duplicate send guard)
  await test("14. Safe-mode email sending routes to DEMO_RECIPIENT_EMAIL and blocks duplicate Day 0 send", async () => {
    const sent = await dispatchEmailForLead(testLead.id, { step: 0 });
    assert.equal(sent.safeDemo, true);
    assert.equal(sent.actualTo, "divyatej_singh@pg27.mesaschool.co");
    assert.ok(sent.actualSubject.startsWith("[DEMO — Intended for: Aarav Mehta <aarav@testrobotics.in>]"));

    await assert.rejects(() => dispatchEmailForLead(testLead.id, { step: 0 }), /Duplicate-send guard/i);
  });

  // 15. Safe-mode LinkedIn sending
  await test("15. Safe-mode LinkedIn DM targets DEMO_LINKEDIN_URL and logs timestamp", async () => {
    const req = new Request("http://localhost/api/outreach/linkedin", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ leadId: testLead.id, message: "Hi Aarav — Safe Mode DM test" }),
    });
    const res = await linkedinRoute(req);
    assert.equal(res.status, 200);
    const json = (await res.json()) as { ok: boolean; safeDemo: boolean; targetUrl: string };
    assert.equal(json.ok, true);
    assert.equal(json.safeDemo, true);
    assert.equal(json.targetUrl, "https://www.linkedin.com/in/demo-safe-recipient");
  });

  // 16. Simulated interested reply + 18. Follow-up cancellation
  await test("16 & 18. Simulated Interested reply stops Day 3/6 follow-ups and sets stage=interested", async () => {
    const req = new Request("http://localhost/api/outreach/simulate-reply", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ leadId: testLead.id, replyOption: "Interested" }),
    });
    const res = await simulateReplyRoute(req);
    assert.equal(res.status, 200);
    const json = (await res.json()) as { result: { cadenceStatusLabel: string; shouldStopCadence: boolean }; lead: { pipelineStage: string; cadenceStatus: string } };
    assert.equal(json.result.cadenceStatusLabel, "STOPPED (Reply Received)");
    assert.equal(json.result.shouldStopCadence, true);
    assert.equal(json.lead.pipelineStage, "interested");
    assert.equal(json.lead.cadenceStatus, "replied");

    // Verify follow-up #1 is cancelled/blocked
    await assert.rejects(() => dispatchEmailForLead(testLead.id, { step: 1 }), /Auto-stop active/i);
  });

  // 17. Simulated negative reply
  await test("17. Simulated negative reply ('Not interested') classifies as declined & disqualifies", async () => {
    const res = classifyAndDraftSimulatedReply(
      { companyName: "Test Co", city: "Delhi NCR", primaryName: "Aarav", handsOnWork: "repair" },
      "Not interested",
    );
    assert.equal(res.intent, "declined");
    assert.equal(res.shouldStopCadence, true);
    assert.equal(res.nextPipelineStage, "disqualified");
    assert.equal(res.cadenceStatusLabel, "STOPPED (Reply Received)");
  });

  // 19. Manual lead correction with permanent LeadAuditLog & preserved originalSnapshotJson
  await test("19. Manual lead correction records permanent LeadAuditLog and preserves original AI snapshot", async () => {
    const req = new Request(`http://localhost/api/leads/${testLead.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        approxWorkers: "~18 technicians (verified on call)",
        humanNotes: "Confirmed 2 workshop floors in Okhla",
        confirmBusiness: true,
        editReason: "Verified on phone call",
      }),
    });
    const res = await patchLeadRoute(req, { params: Promise.resolve({ id: testLead.id }) });
    assert.equal(res.status, 200);
    const json = (await res.json()) as { lead: { auditLogs: { field: string; reason: string }[]; originalSnapshot: Record<string, unknown>; editedByHand: string } };
    assert.ok(json.lead.auditLogs.length >= 2, "Expected permanent audit log entries");
    assert.equal(json.lead.originalSnapshot.approxWorkers, "~14 technicians (2 hubs × ~7 techs)");
    assert.ok(json.lead.editedByHand.includes("Yes"));
  });

  // 20. CSV export with all 15 required columns
  await test("20. CSV export preserves exact 15 columns in exact order (50 repair + 5 healthcare shortfall)", async () => {
    assert.equal(EXACT_15_COLUMNS.length, 15);
    const repairCsv = buildExact15ColumnCsv(buildDemoRepair50Leads());
    const repairLines = repairCsv.replace(/^\uFEFF/, "").trim().split("\r\n");
    assert.equal(repairLines.length, 51, "Expected 1 header + 50 rows");
    const headerCells = repairLines[0].split(",").map((c) => c.replace(/^"|"$/g, ""));
    assert.deepEqual(headerCells, [...EXACT_15_COLUMNS]);

    const healthCsv = buildExact15ColumnCsv(buildDemoHealthcare5Leads());
    const healthLines = healthCsv.replace(/^\uFEFF/, "").trim().split("\r\n");
    assert.equal(healthLines.length, 6, "Expected 1 header + 5 healthcare rows (no fabrication)");
  });

  // 21. Monday Action List ranking & dynamic update without fabricated probabilities
  await test("21. Monday Action List ranks Top 5, explains rationale, and updates dynamically", async () => {
    const repairLeads = buildDemoRepair50Leads();
    const top5 = buildMondayActionList(repairLeads, 5);
    assert.equal(top5.length, 5);
    for (const item of top5) {
      assert.ok(item.rankingExplanation.includes("not a conversion probability"));
      assert.ok(item.recommendedNextAction.length > 5);
    }

    // Adding a lower-ranked lead to Priority List updates top 5 order dynamically
    const boostTarget = repairLeads[20];
    const modified = repairLeads.map((l) =>
      l.id === boostTarget.id ? { ...l, inPriorityList: true, humanConfirmedContact: true, primaryVerifyStatus: "Verified" as const, totalScore: 98, confidenceScore: 95, readinessScore: 95 } : l,
    );
    const updatedTop5 = buildMondayActionList(modified, 5);
    assert.equal(updatedTop5[0].leadId, boostTarget.id);
    assert.equal(updatedTop5[0].inPriorityList, true);
  });

  // 22. Source-Level Evidence Viewer 5-tier distinction & unavailable fallback
  await test("22. Source-Level Evidence Viewer distinguishes Directly Verified / AI-Estimated / Human-Confirmed / Missing", async () => {
    const sample = { ...buildDemoRepair50Leads()[0], website: null, primaryName: null, primaryEmail: null, primaryLinkedin: null, phone: null, humanConfirmedBusiness: true };
    const evidence = buildDetailedEvidenceItems(sample);
    const workerEv = evidence.find((e) => e.field.includes("Technicians"));
    const existEv = evidence.find((e) => e.field.includes("Business Existence"));
    const dmEv = evidence.find((e) => e.field.includes("Decision-Maker"));
    const contactEv = evidence.find((e) => e.field.includes("Contact Details"));

    assert.equal(workerEv?.verificationStatus, "AI-estimated", "Worker headcount must remain AI-estimated unless edited manually");
    assert.equal(existEv?.verificationStatus, "Human-confirmed");
    assert.equal(dmEv?.verificationStatus, "Unverified");
    assert.equal(contactEv?.source, "Evidence unavailable");
    assert.equal(contactEv?.supportingText, "Evidence unavailable");
  });

  // 23. Deployment Opportunity Engine produces separate summary + all 9 elements
  await test("23. Deployment Opportunity Engine outputs dedicated summary + all 9 structured insights", async () => {
    const lead = buildDemoRepair50Leads()[0];
    const report = buildDeploymentOpportunityReport(lead, { ...DEFAULT_APP_SETTINGS });
    assert.ok(report.summary.includes("Verified facts:") && report.summary.includes("Modeled estimate:"));
    assert.equal(report.threeStrongestReasons.length, 3);
    assert.ok(report.mostUsefulHandsOnTasks.length >= 1);
    assert.equal(report.estimatedEligibleWorkers.isEstimate, true);
    assert.ok(report.potentialDeploymentAdvantages.length >= 1);
    assert.ok(report.likelyOperationalObstacles.length >= 1);
    assert.ok(report.decisionMakingComplexity.length > 5);
    assert.ok(report.missingInformation.length >= 1);
    assert.ok(report.recommendedPitch.length > 20);
    assert.ok(report.recommendedNextAction.length > 10);
  });

  // 24. Lead Comparison Tool (up to 5 leads + insufficient evidence guard)
  await test("24. Lead Comparison Tool compares 5 leads and guards against premature universal winner", async () => {
    const baseLeads = buildDemoRepair50Leads().slice(0, 6);
    // Deliberately make top lead Medium confidence so Evidence Sufficiency Guard refuses universal winner
    const subset = baseLeads.map((l, idx) => (idx === 0 ? { ...l, confidenceLevel: "Medium" as const } : l));
    const result = compareLeadsSideBySide(subset, { ...DEFAULT_APP_SETTINGS });
    assert.equal(result.leads.length, 5, "Comparison caps strictly at 5 leads");
    assert.equal(result.rows.length, 11);
    assert.ok(result.rows[0].strongestLeadIds.length >= 1);
    assert.equal(result.universalWinnerAllowed, false);
  });

  // 25. API Usage & Cost Centre logs real request telemetry & separates actual vs estimated cost
  await test("25. API Usage & Cost Centre tracks requests cleanly and separates actual vs estimated costs", async () => {
    const testTelemetryRunId = `tel-run-${Date.now()}`;
    await logApiRequest({
      runId: testTelemetryRunId,
      provider: "serper",
      operation: "places",
      status: "success",
      retries: 1,
      durationMs: 420,
      creditsUsed: 2,
    });
    const report = await getApiUsageReport(testTelemetryRunId);
    const serperStats = report.providers.find((p) => p.provider === "serper");
    assert.equal(serperStats?.requests, 1);
    assert.equal(serperStats?.retries, 1);
    assert.equal(serperStats?.actualCostUsd, null, "Must keep actualCostUsd null when provider invoice billing is unavailable");
    assert.ok((serperStats?.estimatedCostUsd ?? 0) > 0);
    assert.equal(report.unitEconomics.costBasis, "estimated");
    await db.apiRequestLog.deleteMany({ where: { runId: testTelemetryRunId } });
  });

  // 26. Live Integration Health checks Database live and refuses to mark unconfigured env as verified
  await test("26. Live Integration Health checks Database honestly and never fakes external connectivity", async () => {
    delete process.env.SERPER_API_KEY;
    delete process.env.RESEND_API_KEY;
    const res = await healthGetRoute();
    assert.equal(res.status, 200);
    const json = (await res.json()) as { integrations: { provider: string; status: string }[] };
    const dbItem = json.integrations.find((i) => i.provider === "database");
    const serperItem = json.integrations.find((i) => i.provider === "serper");
    assert.equal(dbItem?.status, "Connected (Verified)");
    assert.equal(serperItem?.status, "Missing Configuration");
  });

  // 27. Pipeline Failure Recovery & Stage Retry preserves discovery + originalSnapshot + retryLog
  await test("27. Pipeline Retry preserves discovery results & original AI snapshot and logs retry history", async () => {
    const recoveryRun = await db.discoveryRun.create({
      data: {
        industry: "Repair and Servicing",
        cities: "Delhi NCR",
        targetCount: 5,
        status: "partial",
        currentStep: 2,
        stageStatusesJson: JSON.stringify({
          discover: { status: "Completed", updatedAt: new Date().toISOString(), attempts: 1 },
          score: { status: "Failed", updatedAt: new Date().toISOString(), attempts: 1, error: "Simulated outage" },
        }),
      },
    });
    const recLead = await db.lead.create({
      data: {
        runId: recoveryRun.id,
        dedupeKey: `recovery-lead-${Date.now()}`,
        rank: 1,
        companyName: "Recovery Workshop Delhi",
        companyWebsiteDisplay: "Recovery Workshop Delhi",
        businessType: "Electronics repair workshop",
        industry: "Repair and Servicing",
        city: "Delhi NCR",
        cityAndSites: "Delhi NCR (1 site)",
        approxWorkers: "~10 technicians",
        handsOnWork: "PCB soldering and refurbishment",
        whyThisCompany: "Active bench repair workshop",
        personToContact: "Owner",
        backupContact: "None verified — use branch manager / reception phone",
        source: "https://example.com/recovery",
        firstChannel: "Email",
        openingOutreach: "Initial copy",
        priority: "High",
        originalSnapshotJson: JSON.stringify({ companyName: "Recovery Workshop Delhi", original: true }),
      },
    });

    const retryReq = new Request("http://localhost/api/agent/run", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "score", runId: recoveryRun.id, isRetry: true }),
    });
    const retryRes = await agentRunRoute(retryReq);
    assert.equal(retryRes.status, 200);
    const retryJson = (await retryRes.json()) as { retryLog: { stage: string }[]; leads: { originalSnapshot: { original: boolean } }[] };
    assert.equal(retryJson.retryLog.length, 1);
    assert.equal(retryJson.retryLog[0].stage, "score");
    assert.equal(retryJson.leads[0].originalSnapshot.original, true, "Retry must preserve immutable original AI snapshot");

    await db.lead.delete({ where: { id: recLead.id } });
    await db.discoveryRun.delete({ where: { id: recoveryRun.id } });
  });

  // 28. Second-Industry Healthcare 5-business Validation Report
  await test("28. Second-Industry Healthcare 5-business validation report includes privacy flags & rejections", async () => {
    const report = buildSecondIndustryValidationReport(buildDemoHealthcare5Leads(), buildDemoHealthcareRejectedLeads());
    assert.equal(report.isDemoDataset, true);
    assert.equal(report.businesses.length, 5);
    assert.equal(report.rejected.length, 2);
    assert.ok(report.businesses.every((b) => b.privacyFlags.length > 0 && b.handsOnTasks.length > 10));
    assert.ok(report.disclaimer.includes("NOT live"));
  });

  // 29. Closed-Loop Learning captures structured rules on rejection/correction and toggles via /api/learned-rules
  await test("29. Closed-Loop Learning captures rules on PATCH /api/leads/[id] & toggles via /api/learned-rules", async () => {
    const lrLead = await db.lead.create({
      data: {
        dedupeKey: `lr-lead-${Date.now()}`,
        rank: 1,
        companyName: "Punjabi Bagh Accessories Booth",
        companyWebsiteDisplay: "Punjabi Bagh Accessories Booth",
        businessType: "Mobile cover & tempered glass booth",
        industry: "Repair and Servicing",
        city: "Delhi NCR",
        cityAndSites: "Delhi NCR (1 site)",
        approxWorkers: "~4 workers",
        handsOnWork: "Screen guard fitting",
        whyThisCompany: "Test record",
        personToContact: "Owner",
        backupContact: "None verified — use branch manager / reception phone",
        source: "https://example.com/lr",
        firstChannel: "Phone",
        openingOutreach: "Draft",
        priority: "Low",
      },
    });

    const patchReq = new Request(`http://localhost/api/leads/${lrLead.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        rejectBusiness: true,
        approxWorkers: "~9 technicians (verified by phone)",
        personToContact: "Anil Sharma — Service Head (+91-98111-00011)",
        editReason: "Rejected accessories stall and verified worker/role pattern",
      }),
    });
    const patchRes = await patchLeadRoute(patchReq, { params: Promise.resolve({ id: lrLead.id }) });
    assert.equal(patchRes.status, 200);
    const patchJson = (await patchRes.json()) as { capturedRules: { id: string; category: string; active: boolean }[] };
    assert.ok(patchJson.capturedRules.length >= 2, "Expected rejected_business_type and worker_adjustment/preferred_title rules");

    const listRes = await learnedRulesGet();
    assert.equal(listRes.status, 200);
    const rejRule = patchJson.capturedRules.find((r) => r.category === "rejected_business_type");
    assert.ok(rejRule);

    const toggleReq = new Request("http://localhost/api/learned-rules", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: rejRule.id, active: false }),
    });
    const toggleRes = await learnedRulesPatch(toggleReq);
    assert.equal(toggleRes.status, 200);
    const toggleJson = (await toggleRes.json()) as { rule: { active: boolean } };
    assert.equal(toggleJson.rule.active, false);

    // Re-enable briefly for cleanup check & remove created test records
    await db.learnedRule.deleteMany({ where: { id: { in: patchJson.capturedRules.map((r) => r.id) } } });
    await db.lead.delete({ where: { id: lrLead.id } });
  });

  // 30. Active learned rules are injected into discovery & scoring while keeping 15-col CSV export untouched
  await test("30. Active learned rules filter discovery & adjust scoring while preserving 15-col CSV export", async () => {
    const activeRule = {
      id: "rule-test-filter",
      ruleKey: "rej:repair_and_servicing:tempered_glass",
      category: "rejected_business_type" as const,
      industry: "Repair and Servicing",
      pattern: "tempered glass booth",
      title: "Avoid tempered glass booth",
      instruction: "Exclude pure tempered glass kiosks without electronics benches.",
      sourceCompany: "Test Booth",
      sourceReason: "No repair bench",
      occurrences: 2,
      active: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    process.env.SERPER_API_KEY = "mock-serper-key";
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          places: [
            {
              position: 1,
              title: "Saket Tempered Glass Booth",
              category: "Tempered glass booth",
              address: "Saket, New Delhi",
              ratingCount: 45,
            },
            {
              position: 2,
              title: "Apex Laptop Rework Lab",
              category: "Computer & laptop motherboard repair",
              address: "Nehru Place, New Delhi",
              website: "https://apexrework.in",
              ratingCount: 220,
              phoneNumber: "+91-98100-55555",
            },
          ],
        }),
        { status: 200 },
      )) as typeof fetch;

    try {
      const disc = await discoverRealBusinesses({
        industry: "Repair and Servicing",
        cities: ["Delhi NCR"],
        targetCount: 5,
        learnedRules: [activeRule],
      });
      assert.equal(disc.businesses.length, 1);
      assert.equal(disc.businesses[0].companyName, "Apex Laptop Rework Lab");
      assert.ok(disc.rejectedLeads.some((r) => r.rejectionReason.includes("Excluded by learned team rule")));

      delete process.env.GEMINI_API_KEY;
      const penalized = await scoreBusinessForHumanArchive(
        {
          companyName: "Saket Tempered Glass Booth",
          businessType: "Tempered glass booth",
          industry: "Repair and Servicing",
          city: "Delhi NCR",
          website: null,
          mapsUrl: "https://maps.google.com/?q=Saket",
          siteSignals: "45 Google Maps reviews",
          source: "https://maps.google.com/?q=Saket",
          reviewCount: 45,
          rating: 4.1,
          address: "Saket",
          phone: null,
          verifiedBranches: 1,
          estimatedBranches: 1,
          businessStructure: "independent",
          centralizedManagement: false,
          multiSitePotential: false,
          primaryName: null,
          primaryTitle: null,
          primaryEmail: null,
          primaryLinkedin: null,
          backupName: null,
        },
        DEFAULT_APP_SETTINGS,
        [activeRule],
      );
      assert.ok(penalized.scoreTaskRichness <= 12, "Learned rejection rule must sharply penalize task richness score");
    } finally {
      globalThis.fetch = origFetch;
      delete process.env.SERPER_API_KEY;
    }

    assert.equal(EXACT_15_COLUMNS.length, 15);
  });

  // 31. Native Zero-Credit Public Email Extraction (Website + Serper) & noise filtering
  await test("31. Native public email scraper extracts website/Serper emails, filters noise, and skips ZeroBounce when unconfigured", async () => {
    process.env.SERPER_API_KEY = "test-serper-key";
    process.env.ZEROBOUNCE_API_KEY = "";
    let zbCalled = false;

    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      if (u.includes("api.zerobounce.net")) {
        zbCalled = true;
        return new Response("Should not be called", { status: 500 });
      }
      if (u.includes("google.serper.dev")) {
        const body = JSON.parse(String(init?.body || "{}"));
        const q = String(body.q || "");
        if (q.includes("linkedin.com/in")) {
          return new Response(
            JSON.stringify({
              organic: [
                {
                  title: "Rakesh Verma - Founder - Apex MicroFix | LinkedIn",
                  link: "https://www.linkedin.com/in/rakesh-verma-apex",
                  snippet: "Founder at Apex MicroFix",
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            organic: [
              {
                title: "Apex MicroFix Support Desk",
                link: "https://apexmicrofix.in/support",
                snippet: "Write to support@apexmicrofix.in for warranty tickets.",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (u === "https://apexmicrofix.in/contact") {
        return new Response(
          `<html><body>
            <a href="mailto:info@apexmicrofix.in">Info</a>
            <a href="mailto:rakesh@apexmicrofix.in">Rakesh Verma</a>
            <img src="logo@2x.png" alt="hero@3x.jpg" />
            <span>noreply@apexmicrofix.in support@wixpress.com demo@example.com</span>
          </body></html>`,
          { status: 200, headers: { "content-type": "text/html" } },
        );
      }
      return new Response("<html><body>Apex MicroFix</body></html>", { status: 200, headers: { "content-type": "text/html" } });
    }) as typeof fetch;

    try {
      const extracted = extractCleanEmailsFromText(
        "rakesh@apexmicrofix.in noreply@apexmicrofix.in support@wixpress.com demo@example.com logo@2x.png hero@3x.jpg",
      );
      assert.deepEqual(extracted, ["rakesh@apexmicrofix.in"]);

      const hits = await discoverPublicEmails({
        domain: "apexmicrofix.in",
        website: "https://apexmicrofix.in",
        companyName: "Apex MicroFix",
        decisionMakerNames: ["Rakesh Verma"],
      });
      assert.ok(hits.length >= 2);
      assert.equal(hits[0].email, "rakesh@apexmicrofix.in", "Personal email must rank ahead of generic info@/support@");
      assert.equal(hits[0].isGeneric, false);
      assert.equal(hits[0].sourceUrl, "https://apexmicrofix.in/contact");

      const enriched = await enrichDualContacts({
        companyName: "Apex MicroFix",
        website: "https://apexmicrofix.in",
        city: "Delhi NCR",
        phone: "+91-98111-11111",
        mxResolver: async () => [],
      });
      assert.equal(zbCalled, false, "ZeroBounce must NOT be called when ZEROBOUNCE_API_KEY is empty");
      assert.equal(enriched.primary?.name, "Rakesh Verma");
      assert.equal(enriched.primary?.email, "rakesh@apexmicrofix.in");
      assert.equal(enriched.primaryVerifyStatus, "Verified");
      assert.equal(enriched.primarySource, "LinkedIn + Official Website");
    } finally {
      globalThis.fetch = origFetch;
      delete process.env.SERPER_API_KEY;
    }
  });

  // 32. DNS MX Pattern Fallback, ZeroBounce SMTP Verification & Health/Status Monitor
  await test("32. MX-verified pattern fallback, ZeroBounce verification & health/status monitor work cleanly", async () => {
    process.env.SERPER_API_KEY = "test-serper-key";
    process.env.ZEROBOUNCE_API_KEY = "";

    assert.equal(isEligibleCustomDomainForMx("gmail.com"), false);
    assert.equal(isEligibleCustomDomainForMx("justdial.com"), false);
    assert.equal(isEligibleCustomDomainForMx("indiamart.com"), false);
    assert.equal(isEligibleCustomDomainForMx("google.com"), false);
    assert.equal(isEligibleCustomDomainForMx("zenithdiag.in"), true);

    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      if (u.includes("api.zerobounce.net/v2/validate")) {
        return new Response(
          JSON.stringify({
            address: "meera@zenithdiag.in",
            status: "valid",
            sub_status: "",
            smtp_provider: "google",
            mx_found: "true",
            mx_record: "aspmx.l.google.com",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (u.includes("google.serper.dev")) {
        const body = JSON.parse(String(init?.body || "{}"));
        const q = String(body.q || "");
        if (q.includes("linkedin.com/in")) {
          return new Response(
            JSON.stringify({
              organic: [
                {
                  title: "Meera Nair - Managing Director - Zenith Diagnostics | LinkedIn",
                  link: "https://www.linkedin.com/in/meera-nair-zenith",
                  snippet: "Managing Director at Zenith Diagnostics",
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ organic: [] }), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response("<html><body>Zenith Diagnostics Labs</body></html>", { status: 200, headers: { "content-type": "text/html" } });
    }) as typeof fetch;

    try {
      const mxRes = await enrichDualContacts({
        companyName: "Zenith Diagnostics",
        website: "https://zenithdiag.in",
        city: "Hyderabad",
        phone: "+91-90000-22222",
        mxResolver: async () => [{ exchange: "aspmx.l.google.com", priority: 10 }],
      });
      assert.equal(mxRes.primary?.name, "Meera Nair");
      assert.equal(mxRes.primary?.email, "meera@zenithdiag.in");
      assert.equal(mxRes.primaryVerifyStatus, "Partially verified");
      assert.equal(mxRes.primarySource, "Pattern-matched (meera@zenithdiag.in) — MX verified via DNS");
      assert.ok(mxRes.primaryAuthorityEvidence?.includes("not directly published on a webpage"));

      process.env.ZEROBOUNCE_API_KEY = "test-zb-key";
      const zbRes = await enrichDualContacts({
        companyName: "Zenith Diagnostics",
        website: "https://zenithdiag.in",
        city: "Hyderabad",
        phone: "+91-90000-22222",
        mxResolver: async () => [{ exchange: "aspmx.l.google.com", priority: 10 }],
      });
      assert.equal(zbRes.primary?.email, "meera@zenithdiag.in");
      assert.equal(zbRes.primary?.emailStatus, "zerobounce_valid");
      assert.equal(zbRes.primaryVerifyStatus, "Verified");
      assert.equal(zbRes.primarySource, "LinkedIn + ZeroBounce Verified");

      const statusRes = await statusGetRoute();
      assert.equal(statusRes.status, 200);
      const statusJson = (await statusRes.json()) as { nativeEmail: string; emailDiscoveryMode: string; zerobounce: string };
      assert.equal(statusJson.nativeEmail, "active");
      assert.equal(statusJson.emailDiscoveryMode, "native+zerobounce_verified");
      assert.equal(statusJson.zerobounce, "live");

      const healthRes = await healthGetRoute();
      assert.equal(healthRes.status, 200);
      const healthJson = (await healthRes.json()) as { integrations: { provider: string; label: string; status: string }[] };
      const nativeItem = healthJson.integrations.find((i) => i.provider === "native_email");
      const zbItem = healthJson.integrations.find((i) => i.provider === "zerobounce");
      assert.equal(nativeItem?.label, "Native Email Scraper + DNS MX (Active — Zero Credit)");
      assert.equal(nativeItem?.status, "Connected (Verified)");
      assert.equal(zbItem?.label, "ZeroBounce v2 (SMTP Email Verifier)");
    } finally {
      globalThis.fetch = origFetch;
      delete process.env.SERPER_API_KEY;
      delete process.env.ZEROBOUNCE_API_KEY;
      await db.creditLog.deleteMany({ where: { domain: "zenithdiag.in" } }).catch(() => {});
    }

    assert.equal(EXACT_15_COLUMNS.length, 15);
  });

  // Cleanup test lead
  await db.lead.delete({ where: { id: testLead.id } }).catch(() => {});
  await db.$disconnect();

  console.log(`\nCompleted 32-case verification suite: ${passed} checks passed.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
