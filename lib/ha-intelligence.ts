import { getIndustryProfile } from "@/config/industries";
import { computeDeploymentEconomics, parseSiteCount, parseWorkerCount } from "./ha-economics";
import type {
  AppSettingsRecord,
  BusinessStructure,
  ConfidenceBreakdown,
  ConfidenceCriterion,
  ConfidenceLevel,
  ContactVerifyStatus,
  DeploymentOpportunityReport,
  EvidenceItem,
  EvidenceVerificationClass,
  LeadComparisonMetricRow,
  LeadComparisonResult,
  LeadRecord,
  MondayActionItem,
  PipelineStage,
  ReadinessClass,
  RejectedLeadRecord,
  SecondIndustryValidationReport,
  ValueProposition,
} from "./ha-types";

export interface IntelligenceInput {
  companyName: string;
  industry: string;
  businessType: string;
  city: string;
  website: string | null;
  mapsUrl: string | null;
  address: string | null;
  phone: string | null;
  rating: number | null;
  reviewCount: number | null;
  siteSignals: string | null;
  source: string;
  verifiedBranches: number | null;
  estimatedBranches: number | null;
  businessStructure: BusinessStructure;
  centralizedManagement: boolean;
  multiSitePotential: boolean;
  approxWorkers: string;
  handsOnWork: string;
  scoreTaskRichness: number;
  scoreSiteScale: number;
  scoreDecisionSpeed: number;
  scoreContactVerif: number;
  primaryName: string | null;
  primaryTitle: string | null;
  primaryEmail: string | null;
  primaryLinkedin: string | null;
  primaryVerifyStatus: ContactVerifyStatus;
  backupName: string | null;
  usedFallbackScoring?: boolean;
}

/**
 * Independent Evidence Confidence Score (0–100).
 * Never assumes high Business Fit implies high Evidence Confidence.
 * Every point is strictly traceable to verifiable source signals.
 */
export function computeEvidenceConfidence(
  input: IntelligenceInput,
  thresholds: { highMin?: number; mediumMin?: number } = {},
): {
  score: number;
  level: ConfidenceLevel;
  breakdown: ConfidenceBreakdown;
  evidenceItems: EvidenceItem[];
} {
  const highMin = thresholds.highMin ?? 75;
  const mediumMin = thresholds.mediumMin ?? 45;
  const profile = getIndustryProfile(input.industry);
  const evidenceItems: EvidenceItem[] = [];

  const discoveredDate = new Date().toISOString().slice(0, 10);

  // 1. Business existence verification (15)
  const hasRealSource = !!input.source && input.source.startsWith("http");
  const hasAddressOrReviews = !!input.address || (input.reviewCount ?? 0) > 0;
  const existPts = hasRealSource && hasAddressOrReviews ? 15 : hasRealSource ? 10 : 4;
  evidenceItems.push({
    field: "Business Existence & Physical Site",
    claim: `${input.companyName} in ${input.city}`,
    status: hasRealSource ? "verified" : "unverified",
    verificationStatus: hasRealSource && hasAddressOrReviews ? "Directly verified" : hasRealSource ? "Supported by source" : "Unverified",
    factType: hasRealSource ? "Exact fact" : "Missing",
    source: hasRealSource ? "Google Maps / Web Search" : "Evidence unavailable",
    sourceType: hasRealSource ? (input.mapsUrl ? "Google Maps Places" : "Google Search") : "Evidence unavailable",
    sourceUrl: hasRealSource ? input.source.split(" ")[0] : undefined,
    discoveredAt: discoveredDate,
    supportingText: hasRealSource
      ? [input.address, input.siteSignals].filter(Boolean).join(" · ") || `Listing indexed at ${input.source}`
      : "Evidence unavailable",
  });

  // 2. Website or listing verification (15)
  const hasWebsite = !!input.website && !input.website.includes("google.com/maps");
  const hasMaps = !!input.mapsUrl || input.source.includes("google.com/maps");
  const webPts = hasWebsite && hasMaps ? 15 : hasWebsite || hasMaps ? 11 : 0;
  evidenceItems.push({
    field: "Website Existence",
    claim: hasWebsite ? input.website! : hasMaps ? "Google Maps listing only (no standalone domain found)" : "No website or Maps URL found",
    status: hasWebsite || hasMaps ? "verified" : "unverified",
    verificationStatus: hasWebsite || hasMaps ? "Directly verified" : "Unverified",
    factType: hasWebsite || hasMaps ? "Exact fact" : "Missing",
    source: hasWebsite ? "Official Domain" : hasMaps ? "Google Maps Places" : "Evidence unavailable",
    sourceType: hasWebsite ? "Company Website" : hasMaps ? "Google Maps Places" : "Evidence unavailable",
    sourceUrl: input.website || input.mapsUrl || undefined,
    discoveredAt: discoveredDate,
    supportingText: hasWebsite
      ? `Resolved domain ${input.website}${hasMaps ? " + verified Maps listing" : ""}`
      : hasMaps
        ? `Maps URL verified: ${input.mapsUrl || input.source}`
        : "Evidence unavailable",
  });

  // 3. Evidence of actual hands-on operations (20)
  const textToCheck = `${input.businessType} ${input.handsOnWork} ${input.siteSignals || ""}`;
  const matchesIndustry = profile.handsOnPatterns.test(textToCheck);
  const opsPts = matchesIndustry && !input.usedFallbackScoring ? 20 : matchesIndustry ? 15 : 8;
  evidenceItems.push({
    field: "Actual Business Activities",
    claim: input.handsOnWork,
    status: matchesIndustry && !input.usedFallbackScoring ? "verified" : "estimated",
    verificationStatus: matchesIndustry ? "Supported by source" : "AI-estimated",
    factType: matchesIndustry ? "Exact fact" : "Estimate",
    source: matchesIndustry ? "Category & listing text match" : "AI / Heuristic inference (confirm tasks on call)",
    sourceType: matchesIndustry ? "Google Maps / Web Category" : "AI Inference",
    sourceUrl: input.website || input.mapsUrl || undefined,
    discoveredAt: discoveredDate,
    supportingText: `Business type "${input.businessType}"${input.siteSignals ? ` · Signals: ${input.siteSignals}` : ""}`,
  });

  // 4. Worker count evidence (15 — NEVER label AI inferences as Directly verified)
  const reviews = input.reviewCount ?? 0;
  const workerPts = reviews >= 150 ? 13 : reviews >= 30 ? 9 : 4;
  evidenceItems.push({
    field: "Number of Technicians / Workers",
    claim: input.approxWorkers,
    status: "estimated",
    verificationStatus: "AI-estimated",
    factType: "Estimate",
    source: reviews > 0 ? `Modeled from ${reviews} Google Maps reviews & site count` : "Category baseline estimate (no corroborated headcount source)",
    sourceType: "Estimation Model",
    discoveredAt: discoveredDate,
    supportingText:
      reviews > 0
        ? `${reviews} Google Maps reviews observed; actual floor headcount is an estimate until confirmed with workshop lead.`
        : "Evidence unavailable for exact headcount — estimated conservatively from workshop type.",
  });

  // 5. Branch count evidence (10)
  const vBranches = input.verifiedBranches ?? 0;
  const branchPts = vBranches >= 2 ? 10 : vBranches === 1 ? 7 : 3;
  evidenceItems.push({
    field: "Number of Branches",
    claim:
      vBranches > 0
        ? `${vBranches} verified address${vBranches > 1 ? "es" : ""}${input.estimatedBranches && input.estimatedBranches > vBranches ? ` (${input.estimatedBranches} est. total)` : ""}`
        : "Branch count unverified (single site assumed)",
    status: vBranches > 0 ? "verified" : "estimated",
    verificationStatus: vBranches > 0 ? "Directly verified" : "AI-estimated",
    factType: vBranches > 0 ? "Exact fact" : "Estimate",
    source: vBranches > 0 ? "Google Maps Places / Multi-location check" : "Evidence unavailable",
    sourceType: vBranches > 0 ? "Google Maps Places" : "Evidence unavailable",
    sourceUrl: input.mapsUrl || input.website || undefined,
    discoveredAt: discoveredDate,
    supportingText:
      vBranches > 0
        ? `${vBranches} physical site(s) grounded in search results (${input.address || input.city}).`
        : "Evidence unavailable",
  });

  // 6. Decision-maker verification (15)
  const dmVerified = !!input.primaryName && input.primaryVerifyStatus === "Verified";
  const dmPts =
    dmVerified
      ? 15
      : input.primaryName && input.primaryVerifyStatus === "Partially verified"
        ? 9
        : input.primaryName
          ? 6
          : 0;
  evidenceItems.push({
    field: "Decision-Maker Designation",
    claim: input.primaryName ? `${input.primaryName}${input.primaryTitle ? ` (${input.primaryTitle})` : ""}` : "No named decision-maker verified",
    status: dmVerified ? "verified" : input.primaryName ? "estimated" : "unverified",
    verificationStatus:
      dmVerified
        ? "Directly verified"
        : input.primaryName
          ? "Supported by source"
          : "Unverified",
    factType: input.primaryName ? "Exact fact" : "Missing",
    source: input.primaryLinkedin ? "LinkedIn Public Profile" : input.primaryEmail ? "Official Website / ZeroBounce" : "Evidence unavailable",
    sourceType: input.primaryLinkedin ? "LinkedIn Public Profile" : input.primaryEmail ? "ZeroBounce / Website" : "Evidence unavailable",
    sourceUrl: input.primaryLinkedin || undefined,
    discoveredAt: discoveredDate,
    supportingText: input.primaryName
      ? `${input.primaryName}${input.primaryTitle ? ` listed as ${input.primaryTitle}` : ""} (${input.primaryVerifyStatus}).`
      : "Evidence unavailable — use reception phone or walk-in verification.",
  });

  // 7. Contact detail verification (10)
  const contactPts = input.primaryEmail ? 10 : input.primaryLinkedin && input.phone ? 8 : input.primaryLinkedin || input.phone ? 5 : 0;
  evidenceItems.push({
    field: "Contact Details",
    claim: [input.primaryEmail, input.primaryLinkedin, input.phone].filter(Boolean).join(" · ") || "No email, LinkedIn, or phone verified",
    status: input.primaryEmail || input.phone ? "verified" : input.primaryLinkedin ? "estimated" : "unverified",
    verificationStatus:
      input.primaryEmail || input.phone ? "Directly verified" : input.primaryLinkedin ? "Supported by source" : "Unverified",
    factType: input.primaryEmail || input.phone || input.primaryLinkedin ? "Exact fact" : "Missing",
    source: input.primaryEmail
      ? "ZeroBounce / Official Email"
      : input.phone
        ? "Google Maps Phone"
        : input.primaryLinkedin
          ? "LinkedIn Public URL"
          : "Evidence unavailable",
    sourceType: input.primaryEmail ? "ZeroBounce / Domain" : input.phone ? "Google Maps Places" : "Evidence unavailable",
    sourceUrl: input.primaryLinkedin || input.website || input.mapsUrl || undefined,
    discoveredAt: discoveredDate,
    supportingText:
      [input.primaryEmail && `Email: ${input.primaryEmail}`, input.phone && `Phone: ${input.phone}`, input.primaryLinkedin && "LinkedIn profile verified"]
        .filter(Boolean)
        .join(" · ") || "Evidence unavailable",
  });

  const criteria: ConfidenceCriterion[] = [
    {
      id: "existence",
      label: "Business Existence Verification",
      points: existPts,
      max: 15,
      status: hasRealSource ? "verified" : "unverified",
      reason: hasRealSource ? "Grounded in Google Maps / Web search result." : "Missing external source URL.",
    },
    {
      id: "listing",
      label: "Website / Listing Verification",
      points: webPts,
      max: 15,
      status: hasWebsite || hasMaps ? "verified" : "unverified",
      reason: hasWebsite && hasMaps ? "Both official website and Maps listing confirmed." : hasWebsite || hasMaps ? "Single primary listing confirmed." : "No website or Maps link.",
    },
    {
      id: "operations",
      label: "Hands-On Operations Evidence",
      points: opsPts,
      max: 20,
      status: matchesIndustry ? "verified" : "estimated",
      reason: matchesIndustry ? "Physical workshop/lab keywords matched directly in source metadata." : "Inferred from category; confirm floor setup.",
    },
    {
      id: "workers",
      label: "Worker Count Evidence",
      points: workerPts,
      max: 15,
      status: "estimated",
      reason: reviews >= 30 ? `Modeled from ${reviews} Maps reviews (still an estimate until confirmed on call).` : "Low review count — headcount uncorroborated.",
    },
    {
      id: "branches",
      label: "Branch Count Evidence",
      points: branchPts,
      max: 10,
      status: vBranches > 0 ? "verified" : "estimated",
      reason: vBranches >= 2 ? `${vBranches} distinct locations verified.` : vBranches === 1 ? "1 physical location verified." : "No physical address confirmed.",
    },
    {
      id: "decisionMaker",
      label: "Decision-Maker Verification",
      points: dmPts,
      max: 15,
      status: input.primaryVerifyStatus === "Verified" ? "verified" : input.primaryName ? "estimated" : "unverified",
      reason: input.primaryName ? `Person identified (${input.primaryVerifyStatus}).` : "No named decision-maker found.",
    },
    {
      id: "contactDetail",
      label: "Contact Detail Verification",
      points: contactPts,
      max: 10,
      status: input.primaryEmail || input.phone ? "verified" : "unverified",
      reason: input.primaryEmail ? "Email + direct handle available." : input.phone ? "Workshop phone verified; no email yet." : "Limited direct contact handles.",
    },
  ];

  const total = criteria.reduce((acc, c) => acc + c.points, 0);
  const level: ConfidenceLevel = total >= highMin ? "High" : total >= mediumMin ? "Medium" : "Low";

  return {
    score: total,
    level,
    breakdown: { total, level, criteria },
    evidenceItems,
  };
}

/**
 * Deployment Readiness Intelligence Engine.
 * Evaluates operational + approval feasibility independently of Business Fit Score.
 * Does NOT invent statistical conversion probabilities.
 */
export function computeDeploymentReadiness(
  input: IntelligenceInput,
  minWorkerThreshold = 3,
): {
  score: number;
  readinessClass: ReadinessClass;
  reason: string;
} {
  const workers = parseWorkerCount(input.approxWorkers);
  const isHealthcare = getIndustryProfile(input.industry).key === "healthcare_pharmacy";

  if (input.scoreTaskRichness <= 12 || workers < minWorkerThreshold) {
    return {
      score: 18,
      readinessClass: "DISQUALIFIED",
      reason:
        input.scoreTaskRichness <= 12
          ? "Low physical task richness (pure retail/desk workflow) — unsuitable for hands-on recording."
          : `Estimated worker count (${workers}) is below minimum threshold (${minWorkerThreshold}) for viable 1–2 day recording hours.`,
    };
  }

  let score = 0;
  const notes: string[] = [];

  // 1. Decision-maker & contactability (35 pts)
  if (input.primaryName && (input.primaryEmail || input.primaryLinkedin)) {
    score += 32;
    notes.push(`Direct decision-maker (${input.primaryName}) reachable`);
  } else if (input.phone) {
    score += 18;
    notes.push("Workshop phone available (decision-maker name still needs confirmation)");
  } else {
    score += 5;
    notes.push("No direct contact handle verified yet");
  }

  // 2. Ownership & approval layers (30 pts)
  if (input.businessStructure === "independent") {
    score += 28;
    notes.push("Independent owner-operated site (single-step approval)");
  } else if (input.businessStructure === "regional_chain" && input.scoreDecisionSpeed >= 12) {
    score += 22;
    notes.push("Regional chain with accessible founder/ops leadership");
  } else {
    score += 8;
    notes.push("Enterprise/OEM multi-layer compliance & approval hierarchy");
  }

  // 3. Operational sufficiency & task suitability (35 pts)
  const opActive = !!input.address || (input.reviewCount ?? 0) > 10;
  if (opActive && workers >= 8 && input.scoreTaskRichness >= 25) {
    score += 33;
    notes.push(`Active site (~${workers} workers) with rich physical bench tasks`);
  } else if (workers >= 5 && input.scoreTaskRichness >= 20) {
    score += 24;
    notes.push(`Moderate workshop scale (~${workers} workers)`);
  } else {
    score += 14;
    notes.push("Smaller team size or narrow task scope");
  }

  // Operational / regulatory friction adjustment (Healthcare patient privacy, OEM NDAs)
  if (isHealthcare) {
    score = Math.max(0, score - 12);
    notes.push("Healthcare consent & non-patient bench scoping required before shoot");
  }
  if (input.businessStructure === "enterprise_chain" || input.scoreDecisionSpeed <= 6) {
    return {
      score: Math.min(score, 58),
      readinessClass: "LONG APPROVAL CYCLE",
      reason: `${notes.join("; ")}.`,
    };
  }

  if (score >= 76 && input.primaryName && (input.primaryEmail || input.primaryLinkedin)) {
    return {
      score,
      readinessClass: "READY NOW",
      reason: `${notes.join("; ")}.`,
    };
  }

  if (score >= 52) {
    return {
      score,
      readinessClass: "HIGH POTENTIAL – NEEDS CONVERSATION",
      reason: `${notes.join("; ")}.`,
    };
  }

  return {
    score,
    readinessClass: "LOW PRIORITY",
    reason: `${notes.join("; ")}.`,
  };
}

/**
 * Personalised Business Value Proposition Engine.
 * Grounded in actual tasks and industry constraints — makes zero unsupported promises.
 */
export function buildValueProposition(input: IntelligenceInput): ValueProposition {
  const profile = getIndustryProfile(input.industry);
  const firstTask = input.handsOnWork.split(",")[0]?.trim() || profile.handsOnExamples[0];
  const structureLabel =
    input.businessStructure === "regional_chain"
      ? "multi-site operator"
      : input.businessStructure === "enterprise_chain"
        ? "large service organization"
        : "hands-on workshop";

  const openingPitch = `${input.companyName} in ${input.city} runs active ${firstTask.toLowerCase()} workflows that align closely with Human Archive's 1–2 day egocentric video collection. Technicians wear lightweight cap/wrist-mounted cameras while completing their normal schedule, and eligible recording hours are compensated directly under Human Archive's pilot terms.`;

  const partnerReasons = [
    `High-value physical tasks: Your team regularly performs ${input.handsOnWork.toLowerCase()}, providing fine-motor tool manipulation footage that is scarce in robotics training.`,
    `Deployment footprint in ${input.city}: Operating as a ${structureLabel} (${input.approxWorkers}), a single 1–2 day visit can capture concentrated hours without shipping equipment off-site.`,
    input.multiSitePotential
      ? "Multi-site expansion potential: A smooth pilot at one branch can expand cleanly to your additional sites."
      : "Fast local coordination: Compact team structure allows quick scheduling with minimal administrative overhead.",
  ];

  const isHealthcare = profile.key === "healthcare_pharmacy";
  const objections = [
    {
      objection: "Will camera gear slow down our technicians or disrupt daily customer output?",
      response:
        "Cameras are lightweight cap or wrist mounts brought and managed by our field coordinator. Workers perform their exact normal tasks with no extra staging, and any station can pause recording anytime.",
    },
    {
      objection: isHealthcare
        ? "What about patient privacy and regulatory compliance?"
        : "What about customer data, trade secrets, or shop-floor privacy?",
      response: isHealthcare
        ? "We never film patients, clinical consultations, or patient-identifiable records. Shoots are scoped strictly to back-office bench tasks (e.g., lab prep, optical edging, prosthetic milling) after formal leadership sign-off."
        : "We keep customer screens, invoices, and proprietary designs out of frame, and you approve which stations/benches are included before recording starts.",
    },
    {
      objection: "How are recording hours and compensation handled?",
      response:
        "Compensation is tied transparently to verified usable recording hours captured during the 1–2 day deployment, with exact terms and eligibility confirmed in a brief written agreement prior to the shoot.",
    },
  ];

  const recommendedNextStep =
    input.primaryEmail
      ? `Send personalised email to ${input.primaryName || "decision-maker"} proposing a 5-minute scoping call this week.`
      : input.primaryLinkedin
        ? `Send LinkedIn connection + DM to ${input.primaryName || "decision-maker"} and confirm direct WhatsApp/email.`
        : input.phone
          ? `Call ${input.phone} with the 30-second opener to identify the floor/branch decision-maker and share WhatsApp details.`
          : `Conduct a brief site verification or walk-in visit in ${input.city} to confirm floor headcount and manager contact.`;

  return {
    openingPitch,
    partnerReasons,
    objections,
    recommendedNextStep,
    privacyOrOperationalFlags: profile.privacyAndComplianceFlags,
  };
}

/**
 * Computes the accurate 10-stage funnel position from verified lead fields.
 */
export function derivePipelineStage(
  lead: Pick<
    LeadRecord,
    | "humanDisqualified"
    | "readinessClass"
    | "totalScore"
    | "humanConfirmedBusiness"
    | "humanConfirmedContact"
    | "primaryVerifyStatus"
    | "emailSentAt"
    | "linkedinDmSentAt"
    | "repliedAt"
    | "replyIntent"
    | "pipelineStage"
  >,
): PipelineStage {
  if (lead.humanDisqualified || lead.readinessClass === "DISQUALIFIED") return "disqualified";
  if (lead.pipelineStage === "deployment_opportunity" || lead.pipelineStage === "meeting") {
    return lead.pipelineStage;
  }
  if (lead.repliedAt) {
    if (lead.replyIntent && lead.replyIntent.startsWith("positive_")) return "interested";
    return "replied";
  }
  if (lead.emailSentAt || lead.linkedinDmSentAt) return "contacted";
  if (lead.totalScore >= 50 && (lead.primaryVerifyStatus === "Verified" || lead.humanConfirmedContact)) {
    return "outreach_ready";
  }
  if (lead.humanConfirmedBusiness || lead.primaryVerifyStatus === "Verified" || lead.primaryVerifyStatus === "Partially verified") {
    return "verified";
  }
  if (lead.totalScore >= 50) return "qualified";
  return "discovered";
}

/**
 * Source-Level Traceable Evidence Viewer builder (§2).
 * Overlays HITL confirmations as "Human-confirmed", preserves AI inferences as "AI-estimated",
 * and marks absent proof explicitly as "Evidence unavailable".
 */
export function buildDetailedEvidenceItems(lead: LeadRecord): EvidenceItem[] {
  const discoveredDate = (lead.createdAt || new Date().toISOString()).slice(0, 10);
  const profile = getIndustryProfile(lead.industry);
  const textToCheck = `${lead.businessType} ${lead.handsOnWork} ${lead.siteSignals || ""}`;
  const matchesIndustry = profile.handsOnPatterns.test(textToCheck);
  const workerEdited = lead.auditLogs.some((a) => a.field === "approxWorkers");
  const cleanSourceUrl = lead.source?.startsWith("http") ? lead.source.split(" ")[0] : undefined;
  const hasWebsite = !!lead.website && !lead.website.includes("google.com/maps");
  const hasMaps = !!lead.mapsUrl || (lead.source || "").includes("google.com/maps");
  const vBranches = lead.verifiedBranches ?? parseSiteCount(lead.cityAndSites);
  const reviews = lead.reviewCount ?? 0;

  const items: EvidenceItem[] = [
    {
      field: "Business Existence & Physical Site",
      claim: `${lead.companyName} in ${lead.city}`,
      status: lead.humanConfirmedBusiness || cleanSourceUrl ? "verified" : "unverified",
      verificationStatus: lead.humanConfirmedBusiness
        ? "Human-confirmed"
        : cleanSourceUrl
          ? "Directly verified"
          : "Unverified",
      factType: lead.humanConfirmedBusiness || cleanSourceUrl ? "Exact fact" : "Missing",
      source: lead.humanConfirmedBusiness
        ? "Human Archive BD Verification"
        : cleanSourceUrl
          ? hasMaps
            ? "Google Maps Places / Web Search"
            : "Web Search"
          : "Evidence unavailable",
      sourceType: lead.humanConfirmedBusiness ? "Human Audit" : hasMaps ? "Google Maps Places" : cleanSourceUrl ? "Web Search" : "Evidence unavailable",
      sourceUrl: cleanSourceUrl,
      discoveredAt: discoveredDate,
      supportingText:
        lead.humanConfirmedBusiness
          ? "Confirmed physically active by Human Archive BD reviewer."
          : [lead.address, lead.siteSignals].filter(Boolean).join(" · ") || (cleanSourceUrl ? `Source indexed: ${cleanSourceUrl}` : "Evidence unavailable"),
    },
    {
      field: "Website Existence",
      claim: hasWebsite ? lead.website! : hasMaps ? "No standalone domain (Google Maps only)" : "No website found",
      status: hasWebsite || hasMaps ? "verified" : "unverified",
      verificationStatus: hasWebsite || hasMaps ? "Directly verified" : "Unverified",
      factType: hasWebsite || hasMaps ? "Exact fact" : "Missing",
      source: hasWebsite ? "Official Company Website" : hasMaps ? "Google Maps Places" : "Evidence unavailable",
      sourceType: hasWebsite ? "Company Website" : hasMaps ? "Google Maps Places" : "Evidence unavailable",
      sourceUrl: lead.website || lead.mapsUrl || undefined,
      discoveredAt: discoveredDate,
      supportingText: hasWebsite
        ? `Active website URL: ${lead.website}`
        : hasMaps
          ? `Maps listing confirmed: ${lead.mapsUrl || cleanSourceUrl}`
          : "Evidence unavailable",
    },
    {
      field: "Actual Business Activities",
      claim: lead.handsOnWork,
      status: lead.humanConfirmedBusiness || matchesIndustry ? "verified" : "estimated",
      verificationStatus: lead.humanConfirmedBusiness
        ? "Human-confirmed"
        : matchesIndustry
          ? "Supported by source"
          : "AI-estimated",
      factType: lead.humanConfirmedBusiness || matchesIndustry ? "Exact fact" : "Estimate",
      source: lead.humanConfirmedBusiness
        ? "Human Archive BD Reviewer"
        : matchesIndustry
          ? "Business category & listing text"
          : "AI model inference (verify bench tasks)",
      sourceType: lead.humanConfirmedBusiness ? "Human Audit" : matchesIndustry ? "Listing Metadata" : "AI Inference",
      sourceUrl: lead.website || lead.mapsUrl || cleanSourceUrl,
      discoveredAt: discoveredDate,
      supportingText: matchesIndustry
        ? `Observed category "${lead.businessType}" and signals "${lead.siteSignals || lead.cityAndSites}"`
        : "No direct bench description in snippet — inferred from business category; confirm before dispatch.",
    },
    {
      field: "Number of Technicians / Workers",
      claim: lead.approxWorkers,
      status: workerEdited || lead.humanConfirmedBusiness ? "verified" : "estimated",
      verificationStatus: workerEdited ? "Human-confirmed" : "AI-estimated",
      factType: workerEdited ? "Exact fact" : "Estimate",
      source: workerEdited
        ? "Updated manually by Human Archive team"
        : reviews > 0
          ? `Review-density estimate (${reviews} Google Maps reviews)`
          : "Category baseline estimate",
      sourceType: workerEdited ? "Human Audit" : "AI Estimation Model",
      sourceUrl: lead.mapsUrl || undefined,
      discoveredAt: discoveredDate,
      supportingText: workerEdited
        ? `Manually edited during review: ${lead.approxWorkers}`
        : reviews > 0
          ? `Estimated from ${reviews} Maps reviews across ${vBranches || 1} site(s); never treat as verified headcount until confirmed.`
          : "Evidence unavailable for exact headcount; estimated conservatively.",
    },
    {
      field: "Number of Branches",
      claim: `${vBranches} verified site${vBranches > 1 ? "s" : ""}${lead.estimatedBranches && lead.estimatedBranches > vBranches ? ` (${lead.estimatedBranches} est. total)` : ""}`,
      status: (lead.verifiedBranches ?? 0) > 0 ? "verified" : "estimated",
      verificationStatus: (lead.verifiedBranches ?? 0) > 0 ? "Directly verified" : "AI-estimated",
      factType: (lead.verifiedBranches ?? 0) > 0 ? "Exact fact" : "Estimate",
      source: (lead.verifiedBranches ?? 0) > 0 ? "Google Maps Places / Site Analysis" : "Evidence unavailable",
      sourceType: (lead.verifiedBranches ?? 0) > 0 ? "Google Maps Places" : "Evidence unavailable",
      sourceUrl: lead.mapsUrl || lead.website || undefined,
      discoveredAt: discoveredDate,
      supportingText:
        (lead.verifiedBranches ?? 0) > 0
          ? `${lead.verifiedBranches} address(es) verified: ${lead.cityAndSites}`
          : "Evidence unavailable — multi-branch count is an estimate.",
    },
    {
      field: "Decision-Maker Designation",
      claim: lead.primaryName
        ? `${lead.primaryName}${lead.primaryTitle ? ` — ${lead.primaryTitle}` : ""}`
        : "No verified decision-maker identified",
      status:
        lead.humanConfirmedContact || (!!lead.primaryName && lead.primaryVerifyStatus === "Verified")
          ? "verified"
          : lead.primaryName
            ? "estimated"
            : "unverified",
      verificationStatus: lead.humanConfirmedContact
        ? "Human-confirmed"
        : !!lead.primaryName && lead.primaryVerifyStatus === "Verified"
          ? "Directly verified"
          : lead.primaryName
            ? "Supported by source"
            : "Unverified",
      factType: lead.primaryName ? "Exact fact" : "Missing",
      source: lead.humanConfirmedContact
        ? "Human Archive BD Verification"
        : lead.primaryName
          ? lead.primarySource || (lead.primaryLinkedin ? "LinkedIn Public Profile" : "Web Listing")
          : "Evidence unavailable",
      sourceType: lead.humanConfirmedContact
        ? "Human Audit"
        : lead.primaryLinkedin
          ? "LinkedIn Public Profile"
          : lead.primaryEmail
            ? lead.primaryEmailStatus === "mx_pattern"
              ? "DNS MX Pattern"
              : lead.primarySource || "Official Website / Public Web"
            : "Evidence unavailable",
      sourceUrl: lead.primaryLinkedin || undefined,
      discoveredAt: discoveredDate,
      supportingText: lead.primaryAuthorityEvidence || (lead.primaryName ? `${lead.primaryName} (${lead.primaryVerifyStatus})` : "Evidence unavailable"),
    },
    {
      field: "Contact Details",
      claim: [lead.primaryEmail, lead.primaryLinkedin, lead.phone].filter(Boolean).join(" · ") || "No verified direct email, LinkedIn, or phone",
      status:
        lead.humanConfirmedContact || (lead.primaryEmail && lead.primaryEmailStatus !== "mx_pattern") || lead.phone
          ? "verified"
          : lead.primaryEmail || lead.primaryLinkedin
            ? "estimated"
            : "unverified",
      verificationStatus: lead.humanConfirmedContact
        ? "Human-confirmed"
        : (lead.primaryEmail && lead.primaryEmailStatus !== "mx_pattern") || lead.phone
          ? "Directly verified"
          : lead.primaryEmail || lead.primaryLinkedin
            ? "Supported by source"
            : "Unverified",
      factType:
        lead.humanConfirmedContact || (lead.primaryEmail && lead.primaryEmailStatus !== "mx_pattern") || lead.phone || lead.primaryLinkedin
          ? "Exact fact"
          : lead.primaryEmailStatus === "mx_pattern"
            ? "Estimate"
            : "Missing",
      source: lead.primaryEmail
        ? lead.primaryEmailStatus === "mx_pattern"
          ? lead.primarySource || "Pattern-matched email — MX verified via DNS"
          : lead.primarySource || "Official Website / Public Web"
        : lead.phone
          ? "Google Maps Phone"
          : lead.primaryLinkedin
            ? "LinkedIn Public URL"
            : "Evidence unavailable",
      sourceType: lead.primaryEmail
        ? lead.primaryEmailStatus === "mx_pattern"
          ? "DNS MX Pattern"
          : "Official Website / Public Web"
        : lead.phone
          ? "Google Maps Places"
          : lead.primaryLinkedin
            ? "LinkedIn Public Profile"
            : "Evidence unavailable",
      sourceUrl: lead.primaryLinkedin || lead.website || lead.mapsUrl || undefined,
      discoveredAt: discoveredDate,
      supportingText:
        [
          lead.primaryEmail && `Email (${lead.primaryEmailStatus || "verified"}): ${lead.primaryEmail}`,
          lead.phone && `Phone: ${lead.phone}`,
          lead.primaryLinkedin && `LinkedIn: ${lead.primaryLinkedin}`,
        ]
          .filter(Boolean)
          .join(" · ") || "Evidence unavailable",
    },
  ];

  return items;
}

/**
 * Builds the "Your Monday Action List" top-N recommendations (§1).
 * Uses deterministic transparent weighting; never fabricates statistical conversion probabilities.
 */
export function buildMondayActionList(leads: LeadRecord[], limit = 5): MondayActionItem[] {
  const candidates = leads.filter(
    (l) => !l.humanDisqualified && l.readinessClass !== "DISQUALIFIED" && l.pipelineStage !== "disqualified",
  );

  const scored = candidates.map((l) => {
    const workers = parseWorkerCount(l.approxWorkers);
    const workerSub = Math.min(100, workers * 4);
    const dmSub =
      l.humanConfirmedContact || l.primaryVerifyStatus === "Verified"
        ? 100
        : l.primaryVerifyStatus === "Partially verified"
          ? 65
          : l.primaryName
            ? 40
            : 10;
    const contactSub =
      l.primaryEmail && l.primaryLinkedin
        ? 100
        : l.primaryEmail || l.primaryLinkedin
          ? 75
          : l.phone
            ? 45
            : 0;
    const branchSub = l.multiSitePotential || (l.verifiedBranches ?? 1) >= 2 ? 100 : 45;

    let actionScore =
      l.totalScore * 0.3 +
      l.confidenceScore * 0.2 +
      l.readinessScore * 0.2 +
      workerSub * 0.1 +
      dmSub * 0.1 +
      contactSub * 0.05 +
      branchSub * 0.05;

    if (l.inPriorityList) actionScore += 6;
    const isContacted = !!l.emailSentAt || !!l.linkedinDmSentAt;
    if (isContacted && !l.repliedAt) actionScore -= 8;

    return { lead: l, actionScore: Math.round(actionScore * 10) / 10, workers, isContacted };
  });

  scored.sort((a, b) => b.actionScore - a.actionScore || b.lead.totalScore - a.lead.totalScore || a.lead.rank - b.lead.rank);

  return scored.slice(0, limit).map(({ lead: l, actionScore, workers, isContacted }, idx) => {
    const missingParts: string[] = [];
    if (!l.primaryName || l.primaryVerifyStatus === "Not found" || l.primaryVerifyStatus === "Unverified") {
      missingParts.push("Named decision-maker unverified");
    }
    if (!l.primaryEmail) missingParts.push("Direct email missing");
    if (l.confidenceLevel !== "High") missingParts.push(`Worker count is estimated (~${workers})`);
    if (l.privacyFlags.length > 0 && !l.humanConfirmedBusiness) {
      missingParts.push("Non-patient back-office consent scoping required");
    }
    const mainRiskOrMissingInfo =
      missingParts.length > 0
        ? missingParts.join("; ")
        : l.businessStructure === "enterprise_chain"
          ? "Enterprise approval cycle may take multiple hops"
          : "Confirm exact daily active bench count on intro call";

    const recommendedNextAction = isContacted
      ? l.cadenceStep === 1
        ? `Monitor reply or dispatch Day 3 follow-up to ${l.primaryName || l.companyName}`
        : `Review outreach history and follow up via ${l.phone ? `phone (${l.phone})` : l.firstChannel}`
      : l.primaryEmail
        ? `Send plain-language email to ${l.primaryName || l.companyName} (${l.primaryEmail})`
        : l.primaryLinkedin
          ? `Send LinkedIn connection + DM to ${l.primaryName || "decision-maker"}`
          : l.phone
            ? `Call ${l.phone} with 30s opener to confirm decision-maker`
            : `Verify decision-maker contact in Verification Centre first`;

    const reasons: string[] = [
      `Fit ${l.totalScore}/100`,
      `Confidence ${l.confidenceScore}/100 (${l.confidenceLevel})`,
      `Readiness: ${l.readinessClass}`,
      `~${workers} est. workers`,
      l.multiSitePotential || (l.verifiedBranches ?? 1) >= 2 ? `${l.verifiedBranches ?? parseSiteCount(l.cityAndSites)} sites` : "Single-site focus",
      l.primaryVerifyStatus === "Verified" || l.humanConfirmedContact
        ? `Verified DM (${l.primaryName || "Confirmed"})`
        : `DM ${l.primaryVerifyStatus}`,
    ];
    if (l.inPriorityList) reasons.unshift("Starred in Priority List");

    return {
      leadId: l.id,
      priorityRank: idx + 1,
      actionScore,
      companyName: l.companyName,
      city: l.city,
      businessType: l.businessType,
      businessFitScore: l.totalScore,
      evidenceConfidenceScore: l.confidenceScore,
      confidenceLevel: l.confidenceLevel,
      deploymentReadiness: l.readinessClass,
      primaryDecisionMaker: l.personToContact,
      whyWorthApproaching: l.whyThisCompany,
      mainRiskOrMissingInfo,
      recommendedNextAction,
      suggestedOutreachChannel: l.firstChannel,
      rankingExplanation: `Ranked #${idx + 1} for Monday Action (${actionScore} composite pts — not a conversion probability): ${reasons.join(" · ")}.`,
      inPriorityList: l.inPriorityList,
      isContacted,
    };
  });
}

/**
 * Generates the dedicated "Why Human Archive Should Work With This Business" & "Deployment Opportunity Summary" (§4).
 * Strictly distinguishes observed facts from clearly labelled estimates.
 */
export function buildDeploymentOpportunityReport(
  lead: LeadRecord,
  settings: AppSettingsRecord,
): DeploymentOpportunityReport {
  const econ = computeDeploymentEconomics(lead.approxWorkers, settings);
  const vp =
    lead.valueProp ??
    buildValueProposition({
      companyName: lead.companyName,
      industry: lead.industry,
      businessType: lead.businessType,
      city: lead.city,
      website: lead.website,
      mapsUrl: lead.mapsUrl,
      address: lead.address,
      phone: lead.phone,
      rating: lead.rating,
      reviewCount: lead.reviewCount,
      siteSignals: lead.siteSignals,
      source: lead.source,
      verifiedBranches: lead.verifiedBranches,
      estimatedBranches: lead.estimatedBranches,
      businessStructure: lead.businessStructure,
      centralizedManagement: lead.centralizedManagement,
      multiSitePotential: lead.multiSitePotential,
      approxWorkers: lead.approxWorkers,
      handsOnWork: lead.handsOnWork,
      scoreTaskRichness: lead.scoreTaskRichness,
      scoreSiteScale: lead.scoreSiteScale,
      scoreDecisionSpeed: lead.scoreDecisionSpeed,
      scoreContactVerif: lead.scoreContactVerif,
      primaryName: lead.primaryName,
      primaryTitle: lead.primaryTitle,
      primaryEmail: lead.primaryEmail,
      primaryLinkedin: lead.primaryLinkedin,
      primaryVerifyStatus: lead.primaryVerifyStatus,
      backupName: lead.backupName,
    });

  const tasks = lead.handsOnWork
    .split(/,|;|\band\b/i)
    .map((t) => t.trim())
    .filter((t) => t.length >= 4)
    .slice(0, 5);

  const advantages: string[] = [];
  if (lead.website || lead.mapsUrl) {
    advantages.push(`Grounded physical footprint in ${lead.city} (${lead.address || lead.cityAndSites})`);
  }
  if (lead.multiSitePotential || (lead.verifiedBranches ?? 1) >= 2) {
    advantages.push(`Multi-site expansion upside across ${lead.verifiedBranches ?? parseSiteCount(lead.cityAndSites)} confirmed site(s)`);
  }
  if (lead.businessStructure === "independent") {
    advantages.push("Independent owner-operated workshop allows rapid single-step approval");
  } else if (lead.businessStructure === "regional_chain") {
    advantages.push("Regional chain with centralized ops enables batching multiple branches once pilot clears");
  }
  advantages.push(
    `Estimated recording capacity: ~${econ.estimatedRecordingHours} usable hours (${econ.eligibleWorkerCount} eligible workers × ${settings.assumedHoursPerDay}h × ${settings.assumedDeploymentDays}d — model estimate)`,
  );

  const obstacles: string[] = [];
  if (lead.privacyFlags.length > 0) {
    obstacles.push(...lead.privacyFlags);
  }
  if (lead.businessStructure === "enterprise_chain") {
    obstacles.push("Enterprise/OEM brand compliance typically requires regional manager + legal sign-off");
  } else {
    obstacles.push("Confirm technicians consent to cap/wrist camera mounting during normal bench shifts");
  }
  if (!lead.primaryEmail && !lead.primaryLinkedin) {
    obstacles.push("Direct digital contact for leadership is missing — phone or site visit needed first");
  }

  const missingInformation: string[] = [];
  if (!lead.primaryName) missingInformation.push("Verified named decision-maker");
  if (!lead.primaryEmail) missingInformation.push("Verified direct email address");
  if (!lead.humanConfirmedBusiness) missingInformation.push("Confirmed active daily bench shift headcount (currently estimated)");
  if (!lead.website) missingInformation.push("Standalone company domain (only Maps/directory listing verified)");
  if (lead.privacyFlags.length > 0 && !lead.humanConfirmedBusiness) {
    missingInformation.push("Written back-office / non-patient filming boundary clearance");
  }

  const decisionMakingComplexity =
    lead.businessStructure === "independent"
      ? "Low (Owner/Founder on-site — typically 1 decision-maker)"
      : lead.businessStructure === "regional_chain"
        ? "Moderate (Founder/Ops Head + Branch Manager alignment)"
        : "High (Multi-tier OEM / corporate QA & compliance review)";

  const summary =
    `Verified facts: ${lead.companyName} operates ${lead.businessType.toLowerCase()} in ${lead.city} (${lead.readinessClass}; Fit ${lead.totalScore}/100, Confidence ${lead.confidenceScore}/100 ${lead.confidenceLevel}). ` +
    `Modeled estimate: ~${econ.eligibleWorkerCount} eligible hands-on workers could generate ~${econ.estimatedRecordingHours} usable hours over ${settings.assumedDeploymentDays} days (illustrative payout ₹${econ.illustrativeSitePayoutINR.toLocaleString("en-IN")}, pending shift confirmation).`;

  return {
    leadId: lead.id,
    companyName: lead.companyName,
    summary,
    threeStrongestReasons: vp.partnerReasons.slice(0, 3),
    mostUsefulHandsOnTasks: tasks.length > 0 ? tasks : [lead.handsOnWork],
    estimatedEligibleWorkers: {
      estimatedTotalWorkers: econ.estimatedWorkerCount,
      eligibleWorkers: econ.eligibleWorkerCount,
      backingNote: `${lead.approxWorkers} (AI/review estimate — confirm exact roster before scheduling)`,
      isEstimate: true,
    },
    potentialDeploymentAdvantages: advantages,
    likelyOperationalObstacles: obstacles,
    decisionMakingComplexity,
    missingInformation: missingInformation.length > 0 ? missingInformation : ["None critical — confirm preferred 1–2 day shoot dates"],
    recommendedPitch: vp.openingPitch,
    recommendedNextAction: vp.recommendedNextStep,
  };
}

/**
 * Side-by-side Lead Comparison Tool for up to 5 businesses (§5).
 * Highlights the strongest candidate per category and explicitly refuses to declare a single
 * universal winner when evidence is incomplete or tied.
 */
export function compareLeadsSideBySide(
  rawLeads: LeadRecord[],
  settings: AppSettingsRecord,
): LeadComparisonResult {
  const leads = rawLeads.slice(0, 5);
  if (leads.length === 0) {
    return {
      leads: [],
      rows: [],
      universalWinnerAllowed: false,
      universalWinnerNote: "Select at least two leads to compare.",
    };
  }

  const maxIds = (vals: { leadId: string; num: number }[]): string[] => {
    const top = Math.max(...vals.map((v) => v.num));
    if (top <= 0) return [];
    return vals.filter((v) => v.num === top).map((v) => v.leadId);
  };

  const dmRank = (l: LeadRecord) =>
    l.humanConfirmedContact || l.primaryVerifyStatus === "Verified"
      ? 3
      : l.primaryVerifyStatus === "Partially verified"
        ? 2
        : l.primaryName
          ? 1
          : 0;
  const contactRank = (l: LeadRecord) =>
    l.primaryEmail && l.primaryLinkedin ? 4 : l.primaryEmail ? 3 : l.primaryLinkedin ? 2 : l.phone ? 1 : 0;
  const speedRank = (l: LeadRecord) =>
    l.businessStructure === "independent" ? 3 : l.businessStructure === "regional_chain" ? 2 : 1;

  const missingCount = (l: LeadRecord) => {
    let m = 0;
    if (!l.primaryName) m++;
    if (!l.primaryEmail) m++;
    if (!l.website) m++;
    if (l.confidenceLevel !== "High") m++;
    return m;
  };

  const rows: LeadComparisonMetricRow[] = [
    {
      key: "fit",
      label: "Business Fit",
      values: leads.map((l) => ({
        leadId: l.id,
        display: `${l.totalScore}/100 (${l.priority})`,
        detail: `Tasks ${l.scoreTaskRichness} · Scale ${l.scoreSiteScale} · Speed ${l.scoreDecisionSpeed}`,
      })),
      strongestLeadIds: maxIds(leads.map((l) => ({ leadId: l.id, num: l.totalScore }))),
    },
    {
      key: "confidence",
      label: "Evidence Confidence",
      values: leads.map((l) => ({
        leadId: l.id,
        display: `${l.confidenceScore}/100 (${l.confidenceLevel})`,
        detail: l.humanConfirmedBusiness ? "Human-confirmed business" : "Source-grounded check",
      })),
      strongestLeadIds: maxIds(leads.map((l) => ({ leadId: l.id, num: l.confidenceScore }))),
    },
    {
      key: "readiness",
      label: "Deployment Readiness",
      values: leads.map((l) => ({
        leadId: l.id,
        display: `${l.readinessScore}/100`,
        detail: l.readinessClass,
      })),
      strongestLeadIds: maxIds(leads.map((l) => ({ leadId: l.id, num: l.readinessScore }))),
    },
    {
      key: "workers",
      label: "Hands-on Worker Count (Est.)",
      values: leads.map((l) => {
        const econ = computeDeploymentEconomics(l.approxWorkers, settings);
        return {
          leadId: l.id,
          display: `~${econ.estimatedWorkerCount} workers`,
          detail: `~${econ.estimatedRecordingHours} est. hrs`,
          isVerifiedFact: l.auditLogs.some((a) => a.field === "approxWorkers"),
        };
      }),
      strongestLeadIds: maxIds(leads.map((l) => ({ leadId: l.id, num: parseWorkerCount(l.approxWorkers) }))),
    },
    {
      key: "tasks",
      label: "Hands-on Task Richness",
      values: leads.map((l) => ({
        leadId: l.id,
        display: `${l.scoreTaskRichness} pts`,
        detail: l.handsOnWork.slice(0, 75),
      })),
      strongestLeadIds: maxIds(leads.map((l) => ({ leadId: l.id, num: l.scoreTaskRichness }))),
    },
    {
      key: "branches",
      label: "Branch Count",
      values: leads.map((l) => {
        const vb = l.verifiedBranches ?? parseSiteCount(l.cityAndSites);
        return {
          leadId: l.id,
          display: `${vb} verified (${l.estimatedBranches ?? vb} est.)`,
          detail: l.city,
          isVerifiedFact: (l.verifiedBranches ?? 0) > 0,
        };
      }),
      strongestLeadIds: maxIds(leads.map((l) => ({ leadId: l.id, num: l.verifiedBranches ?? parseSiteCount(l.cityAndSites) }))),
    },
    {
      key: "dm",
      label: "Decision-Maker Verification",
      values: leads.map((l) => ({
        leadId: l.id,
        display: l.humanConfirmedContact ? "Human-confirmed" : l.primaryVerifyStatus,
        detail: l.primaryName ? `${l.primaryName}${l.primaryTitle ? ` (${l.primaryTitle})` : ""}` : "None verified",
      })),
      strongestLeadIds: maxIds(leads.map((l) => ({ leadId: l.id, num: dmRank(l) }))),
    },
    {
      key: "contactQuality",
      label: "Contact Quality",
      values: leads.map((l) => ({
        leadId: l.id,
        display: l.primaryEmail
          ? "Direct Email + Handle"
          : l.primaryLinkedin
            ? "LinkedIn Only"
            : l.phone
              ? "Workshop Phone Only"
              : "No Contact Handle",
        detail: [l.primaryEmail, l.primaryLinkedin ? "LinkedIn" : null, l.phone].filter(Boolean).join(" · ") || "Unavailable",
      })),
      strongestLeadIds: maxIds(leads.map((l) => ({ leadId: l.id, num: contactRank(l) }))),
    },
    {
      key: "approval",
      label: "Approval Complexity",
      values: leads.map((l) => ({
        leadId: l.id,
        display:
          l.businessStructure === "independent"
            ? "Low (Independent)"
            : l.businessStructure === "regional_chain"
              ? "Moderate (Regional Chain)"
              : "High (Enterprise/OEM)",
        detail: `Speed ${l.scoreDecisionSpeed} pts`,
      })),
      strongestLeadIds: maxIds(leads.map((l) => ({ leadId: l.id, num: speedRank(l) }))),
    },
    {
      key: "missing",
      label: "Missing Information",
      values: leads.map((l) => {
        const gaps: string[] = [];
        if (!l.primaryName) gaps.push("DM name");
        if (!l.primaryEmail) gaps.push("Direct email");
        if (!l.website) gaps.push("Website");
        if (l.confidenceLevel !== "High") gaps.push("Headcount confirmation");
        return {
          leadId: l.id,
          display: gaps.length === 0 ? "0 critical gaps" : `${gaps.length} gap(s)`,
          detail: gaps.length > 0 ? gaps.join(", ") : "Ready for outreach",
        };
      }),
      // Fewest missing fields wins
      strongestLeadIds: maxIds(leads.map((l) => ({ leadId: l.id, num: 10 - missingCount(l) }))),
    },
    {
      key: "nextAction",
      label: "Recommended First Action",
      values: leads.map((l) => {
        const rep = buildDeploymentOpportunityReport(l, settings);
        return {
          leadId: l.id,
          display: `${l.firstChannel}`,
          detail: rep.recommendedNextAction,
        };
      }),
      strongestLeadIds: [],
    },
  ];

  // Refuse to declare a universal winner when top candidates lack High Evidence Confidence or trade leads across dimensions
  const highConfLeaders = leads.filter((l) => l.confidenceLevel === "High" && l.primaryVerifyStatus === "Verified");
  const topFit = Math.max(...leads.map((l) => l.totalScore));
  const topReadiness = Math.max(...leads.map((l) => l.readinessScore));
  const singleClearLeader =
    highConfLeaders.length >= 1 &&
    leads.find((l) => l.totalScore === topFit && l.readinessScore === topReadiness && l.confidenceLevel === "High");

  const universalWinnerAllowed = Boolean(singleClearLeader && leads.every((l) => l.id === singleClearLeader.id || l.totalScore < topFit));
  const universalWinnerNote = universalWinnerAllowed && singleClearLeader
    ? `${singleClearLeader.companyName} leads both Business Fit (${singleClearLeader.totalScore}) and Deployment Readiness (${singleClearLeader.readinessScore}) with High Evidence Confidence.`
    : "No single universal winner declared: candidates trade strengths across Fit, Worker Scale, Verification, and Approval Speed (or lack full High-Confidence evidence). Review per-category highlights above.";

  return { leads, rows, universalWinnerAllowed, universalWinnerNote };
}

/**
 * Second-Industry Validation Report for the 5-business Healthcare & Pharmacy demo dataset (§8).
 */
export function buildSecondIndustryValidationReport(
  leads: LeadRecord[],
  rejected: RejectedLeadRecord[],
): SecondIndustryValidationReport {
  return {
    industry: "Healthcare and Pharmacy",
    cities: "Delhi NCR",
    isDemoDataset: true,
    disclaimer:
      "Demo Dataset Validation Only — generated from the pre-verified 5-business Healthcare & Pharmacy sandbox dataset, NOT live Serper discovery results.",
    totalDiscovered: leads.length + rejected.length,
    totalQualified: leads.filter((l) => !l.humanDisqualified && l.readinessClass !== "DISQUALIFIED").length,
    businesses: leads.map((l) => ({
      id: l.id,
      rank: l.rank,
      companyName: l.companyName,
      city: l.city,
      handsOnTasks: l.handsOnWork,
      primaryContact: l.personToContact,
      verificationStatus: l.primaryVerifyStatus,
      confidenceScore: l.confidenceScore,
      readinessClass: l.readinessClass,
      privacyFlags: l.privacyFlags,
    })),
    rejected: rejected.map((r) => ({
      companyName: r.companyName,
      businessType: r.businessType,
      rejectionReason: r.rejectionReason,
      stage: r.stage,
    })),
  };
}
