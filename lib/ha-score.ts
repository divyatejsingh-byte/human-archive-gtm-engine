import { DEFAULT_APP_SETTINGS, FIRST_CHANNELS, priorityFromScore, type FirstChannel, type Priority } from "@/config/human-archive";
import { getIndustryProfile } from "@/config/industries";
import { geminiJSON, hasGemini } from "./gemini";
import { computeDeploymentEconomics, parseSiteCount, parseWorkerCount } from "./ha-economics";
import {
  buildValueProposition,
  computeDeploymentReadiness,
  computeEvidenceConfidence,
  type IntelligenceInput,
} from "./ha-intelligence";
import {
  formatLearnedRulesForPrompt,
  matchesPreferredTitleRule,
  matchesRejectedBusinessRule,
  workerAdjustmentFactor,
} from "./ha-learning-pure";
import type {
  AppSettingsRecord,
  BusinessStructure,
  ConfidenceBreakdown,
  ConfidenceLevel,
  ContactVerifyStatus,
  EvidenceItem,
  LearnedRuleRecord,
  ReadinessClass,
  ScoreBreakdown,
  ValueProposition,
} from "./ha-types";
import { geminiScoringResponseSchema } from "./ha-validation";

export { computeDeploymentEconomics, parseSiteCount, parseWorkerCount };

export interface ScoringInput {
  companyName: string;
  businessType: string;
  industry: string;
  city: string;
  website: string | null;
  mapsUrl: string | null;
  siteSignals: string;
  source: string;
  reviewCount: number | null;
  rating: number | null;
  address: string | null;
  phone: string | null;
  verifiedBranches: number | null;
  estimatedBranches: number | null;
  businessStructure: BusinessStructure;
  centralizedManagement: boolean;
  multiSitePotential: boolean;
  primaryName: string | null;
  primaryTitle: string | null;
  primaryEmail: string | null;
  primaryLinkedin: string | null;
  primaryVerifyStatus?: ContactVerifyStatus;
  backupName: string | null;
}

export interface ScoringOutput {
  businessType: string;
  cityAndSites: string;
  approxWorkers: string;
  estimatedRecordingHours: number;
  estimatedSitePayoutINR: number;
  handsOnWork: string;
  whyThisCompany: string;
  firstChannel: FirstChannel;
  totalScore: number;
  scoreTaskRichness: number;
  scoreSiteScale: number;
  scoreDecisionSpeed: number;
  scoreContactVerif: number;
  priority: Priority;
  scoreBreakdown: ScoreBreakdown;
  confidenceScore: number;
  confidenceLevel: ConfidenceLevel;
  confidenceBreakdown: ConfidenceBreakdown;
  readinessScore: number;
  readinessClass: ReadinessClass;
  readinessReason: string;
  valueProp: ValueProposition;
  evidenceItems: EvidenceItem[];
  privacyFlags: string[];
  usedFallback: boolean;
  aiAttempted: boolean;
  fallbackReason?: string;
}

const SCORING_SCHEMA = {
  type: "object",
  properties: {
    businessType: { type: "string" },
    cityAndSites: { type: "string" },
    approxWorkers: { type: "string" },
    handsOnWork: { type: "string" },
    whyThisCompany: { type: "string" },
    firstChannel: { type: "string", enum: [...FIRST_CHANNELS] },
    taskRichnessPoints: { type: "integer" },
    taskRichnessReason: { type: "string" },
    siteScalePoints: { type: "integer" },
    siteScaleReason: { type: "string" },
    decisionSpeedPoints: { type: "integer" },
    decisionSpeedReason: { type: "string" },
    contactVerifPoints: { type: "integer" },
    contactVerifReason: { type: "string" },
  },
  required: [
    "businessType",
    "cityAndSites",
    "approxWorkers",
    "handsOnWork",
    "whyThisCompany",
    "firstChannel",
    "taskRichnessPoints",
    "taskRichnessReason",
    "siteScalePoints",
    "siteScaleReason",
    "decisionSpeedPoints",
    "decisionSpeedReason",
    "contactVerifPoints",
    "contactVerifReason",
  ],
};

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function chooseChannelFallback(input: ScoringInput): FirstChannel {
  if (input.primaryEmail) return "Email";
  if (input.primaryLinkedin) return "LinkedIn";
  if (input.phone) return "WhatsApp";
  return "Walk-in";
}

function attachDualIntelligence(
  input: ScoringInput,
  base: {
    businessType: string;
    cityAndSites: string;
    approxWorkers: string;
    handsOnWork: string;
    whyThisCompany: string;
    firstChannel: FirstChannel;
    taskPts: number;
    taskReason: string;
    sitePts: number;
    siteReason: string;
    speedPts: number;
    speedReason: string;
    contactPts: number;
    contactReason: string;
    usedFallback: boolean;
  },
  settings: AppSettingsRecord,
  extra?: { aiAttempted?: boolean; fallbackReason?: string },
): ScoringOutput {
  const totalScore = base.taskPts + base.sitePts + base.speedPts + base.contactPts;
  const economics = computeDeploymentEconomics(base.approxWorkers, settings);
  const profile = getIndustryProfile(input.industry);

  const primaryVerifyStatus: ContactVerifyStatus =
    input.primaryVerifyStatus ??
    (input.primaryName && input.primaryEmail
      ? "Verified"
      : input.primaryName && input.primaryLinkedin
        ? "Partially verified"
        : input.phone
          ? "Unverified"
          : "Not found");

  const intelInput: IntelligenceInput = {
    companyName: input.companyName,
    industry: input.industry,
    businessType: base.businessType,
    city: input.city,
    website: input.website,
    mapsUrl: input.mapsUrl,
    address: input.address,
    phone: input.phone,
    rating: input.rating,
    reviewCount: input.reviewCount,
    siteSignals: input.siteSignals,
    source: input.source,
    verifiedBranches: input.verifiedBranches,
    estimatedBranches: input.estimatedBranches,
    businessStructure: input.businessStructure,
    centralizedManagement: input.centralizedManagement,
    multiSitePotential: input.multiSitePotential,
    approxWorkers: base.approxWorkers,
    handsOnWork: base.handsOnWork,
    scoreTaskRichness: base.taskPts,
    scoreSiteScale: base.sitePts,
    scoreDecisionSpeed: base.speedPts,
    scoreContactVerif: base.contactPts,
    primaryName: input.primaryName,
    primaryTitle: input.primaryTitle,
    primaryEmail: input.primaryEmail,
    primaryLinkedin: input.primaryLinkedin,
    primaryVerifyStatus,
    backupName: input.backupName,
    usedFallbackScoring: base.usedFallback,
  };

  const confidence = computeEvidenceConfidence(intelInput, {
    highMin: settings.confidenceHighMin,
    mediumMin: settings.confidenceMediumMin,
  });
  const readiness = computeDeploymentReadiness(intelInput, settings.minWorkerThreshold);
  const valueProp = buildValueProposition(intelInput);

  return {
    businessType: base.businessType,
    cityAndSites: base.cityAndSites,
    approxWorkers: base.approxWorkers,
    estimatedRecordingHours: economics.estimatedRecordingHours,
    estimatedSitePayoutINR: economics.illustrativeSitePayoutINR,
    handsOnWork: base.handsOnWork,
    whyThisCompany: base.whyThisCompany,
    firstChannel: base.firstChannel,
    totalScore,
    scoreTaskRichness: base.taskPts,
    scoreSiteScale: base.sitePts,
    scoreDecisionSpeed: base.speedPts,
    scoreContactVerif: base.contactPts,
    priority: priorityFromScore(totalScore),
    scoreBreakdown: {
      total: totalScore,
      criteria: [
        { id: "taskRichness", label: "Hands-On Task Richness", points: base.taskPts, max: settings.weightTaskRichness, reason: base.taskReason },
        { id: "siteScale", label: "Site Scale & Worker Density", points: base.sitePts, max: settings.weightSiteScale, reason: base.siteReason },
        { id: "decisionSpeed", label: "Decision Speed", points: base.speedPts, max: settings.weightDecisionSpeed, reason: base.speedReason },
        { id: "contactVerif", label: "Contact Verifiability", points: base.contactPts, max: settings.weightContactVerif, reason: base.contactReason },
      ],
    },
    confidenceScore: confidence.score,
    confidenceLevel: confidence.level,
    confidenceBreakdown: confidence.breakdown,
    readinessScore: readiness.score,
    readinessClass: readiness.readinessClass,
    readinessReason: readiness.reason,
    valueProp,
    evidenceItems: confidence.evidenceItems,
    privacyFlags: profile.privacyAndComplianceFlags,
    usedFallback: base.usedFallback,
    aiAttempted: extra?.aiAttempted ?? false,
    fallbackReason: extra?.fallbackReason,
  };
}

function heuristicScore(
  input: ScoringInput,
  settings: AppSettingsRecord,
  extra?: { aiAttempted?: boolean; fallbackReason?: string; learnedRules?: LearnedRuleRecord[] },
): ScoringOutput {
  const profile = getIndustryProfile(input.industry);
  const text = `${input.companyName} ${input.businessType} ${input.siteSignals} ${input.industry}`.toLowerCase();
  const activeRules = (extra?.learnedRules ?? []).filter((r) => r.active).slice(0, 10);

  const wTask = settings.weightTaskRichness;
  const wScale = settings.weightSiteScale;
  const wSpeed = settings.weightDecisionSpeed;
  const wContact = settings.weightContactVerif;

  // 1. Hands-On Task Richness (scaled to wTask + closed-loop rejection rule check)
  let taskRatio = 0.68;
  const rejectedRuleMatch = matchesRejectedBusinessRule(text, activeRules);
  if (rejectedRuleMatch) {
    taskRatio = 0.25;
  } else if (profile.handsOnPatterns.test(text)) {
    taskRatio = 0.88;
  } else if (profile.rejectionPatterns.test(text) || /\b(retail|store|showroom|consulting|software|agency)\b/.test(text)) {
    taskRatio = 0.34;
  }
  const taskPts = clamp(taskRatio * wTask, 0, wTask);

  // 2. Site Scale & Worker Density (scaled to wScale + learned worker adjustment)
  const reviews = input.reviewCount ?? 0;
  const verifiedB = Math.max(1, input.verifiedBranches ?? 1);
  let scaleRatio = 0.53;
  const workerAdj = workerAdjustmentFactor(input.industry, input.businessType || input.industry, activeRules);
  const adjustedBaseline = Math.max(2, Math.round(profile.defaultWorkersPerSite * workerAdj.factor));
  let estWorkers = `~${adjustedBaseline} hands-on workers (1 ${input.city} site, estimated from category baseline${workerAdj.appliedRule ? "; adjusted by learned feedback rule" : ""})`;
  let cityAndSites = `${input.city} (${verifiedB} verified site${verifiedB > 1 ? "s" : ""})`;

  if (verifiedB >= 3 || reviews >= 400) {
    scaleRatio = 0.9;
    const perSite = reviews >= 500 ? adjustedBaseline + 1 : adjustedBaseline;
    const total = Math.max(12, verifiedB * perSite);
    cityAndSites = `${input.city} (${verifiedB > 1 ? `${verifiedB} verified sites` : "High-volume flagship site"})`;
    estWorkers = `~${total} technicians (${verifiedB > 1 ? `${verifiedB} sites × ~${perSite} workers/site` : "high-volume site"}, estimated from ${reviews > 0 ? `${reviews}+ Google Maps reviews` : "multi-site signals"}${workerAdj.appliedRule ? "; adjusted by learned rule" : ""})`;
  } else if (verifiedB === 2 || reviews >= 150) {
    scaleRatio = 0.74;
    const total = verifiedB === 2 ? adjustedBaseline * 2 : adjustedBaseline + 4;
    cityAndSites = `${input.city} (${verifiedB === 2 ? "2 verified sites" : "Active multi-bay site"})`;
    estWorkers = `~${total} technicians (${verifiedB === 2 ? `2 sites × ~${adjustedBaseline} workers` : "busy local site"}, estimated from ${reviews > 0 ? `${reviews} Google Maps reviews` : "listing signals"}${workerAdj.appliedRule ? "; adjusted by learned rule" : ""})`;
  } else if (reviews >= 40) {
    scaleRatio = 0.6;
    estWorkers = `~${adjustedBaseline} technicians (1 active site, estimated from ${reviews} Google Maps reviews${workerAdj.appliedRule ? "; adjusted by learned rule" : ""})`;
  }
  const sitePts = clamp(scaleRatio * wScale, 0, wScale);

  // 3. Decision Speed (scaled to wSpeed)
  let speedRatio = input.businessStructure === "enterprise_chain" ? 0.28 : input.businessStructure === "regional_chain" ? 0.75 : 0.85;
  if (/founder|owner|proprietor|director|partner/i.test(input.primaryTitle ?? "") && input.businessStructure !== "enterprise_chain") {
    speedRatio = 0.95;
  }
  const speedPts = clamp(speedRatio * wSpeed, 0, wSpeed);

  // 4. Contact Verifiability (scaled to wContact + preferred title rule boost)
  let contactRatio = 0.2;
  const preferredTitleMatch = matchesPreferredTitleRule(input.primaryTitle, activeRules);
  if (input.primaryName && (input.primaryEmail || input.primaryLinkedin)) {
    contactRatio = input.backupName ? 1.0 : preferredTitleMatch ? 0.96 : 0.86;
  } else if (input.phone) {
    contactRatio = 0.45;
  }
  const contactPts = clamp(contactRatio * wContact, 0, wContact);

  return attachDualIntelligence(
    input,
    {
      businessType: input.businessType || input.industry,
      cityAndSites,
      approxWorkers: estWorkers,
      handsOnWork: profile.handsOnExamples.slice(0, 3).join(", "),
      whyThisCompany: rejectedRuleMatch
        ? `Penalized by team rule (${rejectedRuleMatch.title}) despite initial listing signals.`
        : `${input.companyName} runs hands-on ${input.businessType.toLowerCase()} workflows in ${input.city}${reviews > 0 ? ` (${reviews} Google Maps reviews)` : ""}, aligning with ${profile.outreachContextHint}.`,
      firstChannel: chooseChannelFallback(input),
      taskPts,
      taskReason: rejectedRuleMatch
        ? `Matched active exclusion rule: ${rejectedRuleMatch.title}.`
        : `Industry pattern evaluation for ${profile.label}.`,
      sitePts,
      siteReason: reviews > 0 ? `${reviews} Google Maps reviews & ${verifiedB} verified site(s).` : "Modeled from category baseline.",
      speedPts,
      speedReason: input.businessStructure === "enterprise_chain" ? "Enterprise/OEM approval layers slow onboarding." : "Independent or regional operator able to approve quickly.",
      contactPts,
      contactReason: preferredTitleMatch
        ? `Matched preferred team contact title (${preferredTitleMatch.title}).`
        : input.primaryName
          ? `Contact candidate identified (${input.primaryName}).`
          : "No direct LinkedIn/email verified yet.",
      usedFallback: true,
    },
    settings,
    extra,
  );
}

/**
 * Industry-agnostic Dual Scoring Engine:
 * 1. Business Fit Score (0–100, using configured AppSettings weights + top 10 active learned rules)
 * 2. Evidence Confidence Score (0–100, strictly traceable)
 * 3. Deployment Readiness Classification
 * 4. Personalised Value Proposition + Privacy Flags
 */
export async function scoreBusinessForHumanArchive(
  input: ScoringInput,
  settings: AppSettingsRecord = { ...DEFAULT_APP_SETTINGS },
  learnedRules: LearnedRuleRecord[] = [],
): Promise<ScoringOutput> {
  const activeRules = learnedRules.filter((r) => r.active).slice(0, 10);
  if (!hasGemini()) {
    return heuristicScore(input, settings, { learnedRules: activeRules });
  }

  const profile = getIndustryProfile(input.industry);
  const wTask = settings.weightTaskRichness;
  const wScale = settings.weightSiteScale;
  const wSpeed = settings.weightDecisionSpeed;
  const wContact = settings.weightContactVerif;
  const rulesBlock = formatLearnedRulesForPrompt(activeRules, 10);

  const system = `You are a Business Development analyst for Human Archive (YC W26).
Human Archive records egocentric (cap/wrist-mounted camera) video of real, skilled, hands-on workers doing their regular jobs over 1–2 day paid deployments in India.

STRICT GROUNDING RULES:
- Use ONLY the facts provided about this real business. NEVER invent branch names, cities, or contact names that aren't in the input.
- Never treat an estimate as a verified fact: label worker headcount estimates clearly with their formula (e.g., "~18 technicians (3 sites × ~6 workers/site, estimated from 400+ Google Maps reviews)").
- For ${profile.label}, focus on ${profile.outreachContextHint}.
${profile.privacyAndComplianceFlags.length ? `- Compliance awareness: ${profile.privacyAndComplianceFlags.join(" ")}` : ""}${rulesBlock}

SCORING RUBRIC (Total 100 points):
1. taskRichnessPoints (0-${wTask}): Skilled physical tasks using hands and tools (examples: ${profile.handsOnExamples.join("; ")}). Heavily penalize pure desk work, retail counters, or simple picking/packing.
2. siteScalePoints (0-${wScale}): Multi-branch chains or high-volume sites with enough active hands-on workers to justify a 1–2 day deployment.
3. decisionSpeedPoints (0-${wSpeed}): Founder-led, owner-operated, or regional chains where one person can approve quickly. Penalize slow corporate conglomerates/OEMs.
4. contactVerifPoints (0-${wContact}): Verified decision-maker found on LinkedIn or official website / ZeroBounce (high if primary + email/backup verified; lower if phone-only or unverified).`;

  const prompt = `Evaluate this real business for Human Archive:
Company Name: ${input.companyName}
Industry: ${input.industry}
Category / Type: ${input.businessType}
City: ${input.city}
Business Structure: ${input.businessStructure} (verified branches: ${input.verifiedBranches ?? 0}, estimated branches: ${input.estimatedBranches ?? 1})
Website: ${input.website ?? "None (Google Maps listing only)"}
Google Maps URL: ${input.mapsUrl ?? "None"}
Address: ${input.address ?? "Not listed"}
Google Maps Rating / Reviews: ${input.rating ?? "N/A"} stars, ${input.reviewCount ?? "N/A"} reviews
Site Signals: ${input.siteSignals}
Verified Primary Contact: ${input.primaryName ? `${input.primaryName} (${input.primaryTitle ?? "Unknown title"}, email: ${input.primaryEmail ?? "none"}, linkedin: ${input.primaryLinkedin ?? "none"})` : "None verified yet"}
Verified Backup Contact: ${input.backupName ?? "None verified"}
Phone: ${input.phone ?? "None listed"}`;

  try {
    const rawJson = await geminiJSON<unknown>({
      system,
      prompt,
      schema: SCORING_SCHEMA,
      temperature: 0.2,
    });

    const parsed = geminiScoringResponseSchema.safeParse(rawJson);
    if (!parsed.success) {
      return heuristicScore(input, settings, {
        aiAttempted: true,
        learnedRules: activeRules,
        fallbackReason: `Gemini output failed Zod validation (${parsed.error.issues[0]?.message || "schema mismatch"})`,
      });
    }
    const raw = parsed.data;

    const taskPts = clamp(raw.taskRichnessPoints, 0, wTask);
    const sitePts = clamp(raw.siteScalePoints, 0, wScale);
    const speedPts = clamp(raw.decisionSpeedPoints, 0, wSpeed);
    const rawContactPts = clamp(raw.contactVerifPoints, 0, wContact);
    const contactPts = !input.primaryName ? Math.min(rawContactPts, input.phone ? Math.round(wContact * 0.45) : Math.round(wContact * 0.2)) : rawContactPts;

    const validChannel = (FIRST_CHANNELS as readonly string[]).includes(raw.firstChannel)
      ? (raw.firstChannel as FirstChannel)
      : chooseChannelFallback(input);

    return attachDualIntelligence(
      input,
      {
        businessType: raw.businessType || input.businessType,
        cityAndSites: raw.cityAndSites || `${input.city} (${Math.max(1, input.verifiedBranches ?? 1)} site)`,
        approxWorkers: raw.approxWorkers,
        handsOnWork: raw.handsOnWork,
        whyThisCompany: raw.whyThisCompany,
        firstChannel: validChannel,
        taskPts,
        taskReason: raw.taskRichnessReason,
        sitePts,
        siteReason: raw.siteScaleReason,
        speedPts,
        speedReason: raw.decisionSpeedReason,
        contactPts,
        contactReason: raw.contactVerifReason,
        usedFallback: false,
      },
      settings,
      { aiAttempted: true },
    );
  } catch (err) {
    return heuristicScore(input, settings, {
      aiAttempted: true,
      learnedRules: activeRules,
      fallbackReason: (err as Error).message || "Gemini API error",
    });
  }
}
