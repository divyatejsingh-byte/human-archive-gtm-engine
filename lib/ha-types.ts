import type { FirstChannel, Priority } from "@/config/human-archive";

export type ConfidenceLevel = "High" | "Medium" | "Low";

export type ReadinessClass =
  | "READY NOW"
  | "HIGH POTENTIAL – NEEDS CONVERSATION"
  | "LONG APPROVAL CYCLE"
  | "LOW PRIORITY"
  | "DISQUALIFIED";

export type ContactVerifyStatus = "Verified" | "Partially verified" | "Unverified" | "Not found";

export type BusinessStructure = "independent" | "regional_chain" | "enterprise_chain";

export type PipelineStage =
  | "discovered"
  | "qualified"
  | "verified"
  | "outreach_ready"
  | "contacted"
  | "replied"
  | "interested"
  | "meeting"
  | "deployment_opportunity"
  | "disqualified";

export interface ScoreCriterion {
  id: "taskRichness" | "siteScale" | "decisionSpeed" | "contactVerif";
  label: string;
  points: number;
  max: number;
  reason: string;
}

export interface ScoreBreakdown {
  total: number;
  criteria: ScoreCriterion[];
}

export interface ConfidenceCriterion {
  id: string;
  label: string;
  points: number;
  max: number;
  status: "verified" | "estimated" | "unverified";
  reason: string;
}

export interface ConfidenceBreakdown {
  total: number;
  level: ConfidenceLevel;
  criteria: ConfidenceCriterion[];
}

export type EvidenceVerificationClass =
  | "Directly verified"
  | "Supported by source"
  | "AI-estimated"
  | "Human-confirmed"
  | "Unverified";

export interface EvidenceItem {
  field: string;
  claim: string;
  status: "verified" | "estimated" | "unverified";
  verificationStatus?: EvidenceVerificationClass;
  factType?: "Exact fact" | "Estimate" | "Missing";
  source: string;
  sourceUrl?: string;
  sourceType?: string;
  discoveredAt?: string;
  supportingText?: string;
}

export type PipelineStageStatus = "Pending" | "Running" | "Completed" | "Partially Completed" | "Failed";

export interface StageStatusRecord {
  status: PipelineStageStatus;
  detail?: string;
  updatedAt: string;
  attempts: number;
  error?: string;
}

export interface RetryLogEntry {
  stage: "discover" | "score" | "enrich" | "draft" | "queue";
  attemptedAt: string;
  previousStatus: PipelineStageStatus;
  outcome: PipelineStageStatus;
  note: string;
}

export interface ValueProposition {
  openingPitch: string;
  partnerReasons: string[];
  objections: { objection: string; response: string }[];
  recommendedNextStep: string;
  privacyOrOperationalFlags: string[];
}

export interface AuditTrailEntry {
  id: string;
  field: string;
  previousValue: string;
  updatedValue: string;
  reason: string;
  createdAt: string;
}

export interface EconomicsAssumptions {
  assumedHoursPerDay: number;
  assumedDeploymentDays: number;
  eligibleWorkerRatio: number;
  illustrativePayoutPerHourINR: number;
}

export interface AppSettingsRecord extends EconomicsAssumptions {
  defaultIndustry: string;
  defaultCities: string;
  defaultTargetCount: number;
  minWorkerThreshold: number;
  weightTaskRichness: number;
  weightSiteScale: number;
  weightDecisionSpeed: number;
  weightContactVerif: number;
  confidenceHighMin: number;
  confidenceMediumMin: number;
  followUpDay1: number;
  followUpDay2: number;
  dailyEmailCap: number;
  dailyDmCap: number;
  safeDemoModeUi: boolean;
}

export interface OutreachKit {
  subject: string;
  openingEmail: string;
  linkedinConnectionNote: string;
  linkedinDm: string;
  whatsappMessage: string;
  phoneScript: [string, string, string];
  followUpDay3: string;
  followUpDay6: string;
  meetingRequest: string;
}

export interface DispatchLog {
  at: string;
  channel: "email" | "linkedin" | "whatsapp" | "phone" | "followup_1" | "followup_2" | "system";
  mode: string;
  target: string;
  intendedFor?: string;
  subject?: string;
  note: string;
  status: "sent" | "logged" | "skipped" | "error";
}

export interface LeadRecord {
  id: string;
  runId: string | null;
  dedupeKey: string;
  rank: number;

  // Core identity (grounded)
  companyName: string;
  website: string | null;
  mapsUrl: string | null;
  companyWebsiteDisplay: string; // Col 2
  businessType: string;          // Col 3
  industry: string;
  city: string;
  cityAndSites: string;          // Col 4
  siteSignals: string | null;
  reviewCount: number | null;
  rating: number | null;
  phone: string | null;
  address: string | null;

  // Branch intelligence
  verifiedBranches: number | null;
  estimatedBranches: number | null;
  businessStructure: BusinessStructure;
  centralizedManagement: boolean;
  multiSitePotential: boolean;

  // Worker economics
  approxWorkers: string;         // Col 5
  estimatedRecordingHours: number;
  estimatedSitePayoutINR: number;
  handsOnWork: string;           // Col 6
  whyThisCompany: string;        // Col 7

  // Business Fit Score (0-100)
  totalScore: number;
  scoreTaskRichness: number;
  scoreSiteScale: number;
  scoreDecisionSpeed: number;
  scoreContactVerif: number;
  scoreBreakdown: ScoreBreakdown | null;

  // Independent Evidence Confidence Score (0-100)
  confidenceScore: number;
  confidenceLevel: ConfidenceLevel;
  confidenceBreakdown: ConfidenceBreakdown | null;

  // Deployment Readiness Intelligence Engine
  readinessScore: number;
  readinessClass: ReadinessClass;
  readinessReason: string | null;

  // Value Prop, Evidence & Privacy
  valueProp: ValueProposition | null;
  evidenceItems: EvidenceItem[];
  privacyFlags: string[];

  // Dual contacts & authority intelligence
  personToContact: string;       // Col 8
  primaryName: string | null;
  primaryTitle: string | null;
  primaryEmail: string | null;
  primaryEmailStatus: string | null;
  primaryLinkedin: string | null;
  primaryVerifyStatus: ContactVerifyStatus;
  primaryAuthorityEvidence: string | null;
  primarySource: string | null;

  backupContact: string;         // Col 9
  backupName: string | null;
  backupTitle: string | null;
  backupEmail: string | null;
  backupLinkedin: string | null;
  backupVerifyStatus: ContactVerifyStatus;
  backupSource: string | null;

  // Provenance, outreach & priority
  source: string;                // Col 10
  firstChannel: FirstChannel;    // Col 11
  outreachSubject: string | null;
  openingOutreach: string;       // Col 12
  priority: Priority;            // Col 13

  // HITL audit & permanent change log
  checkedByYou: boolean;         // Col 14
  editedByHand: string;          // Col 15
  pipelineStage: PipelineStage;
  humanConfirmedBusiness: boolean;
  humanConfirmedContact: boolean;
  humanDisqualified: boolean;
  inPriorityList: boolean;
  humanNotes: string | null;
  originalSnapshot: Record<string, unknown> | null;
  auditLogs: AuditTrailEntry[];

  // Outreach & 3-step follow-up cadence
  cadenceStatus: "ready" | "active" | "replied" | "completed" | "paused" | "stopped";
  cadenceStep: number; // 0, 1 (Day 0), 2 (Day 3), 3 (Day 6)
  nextFollowUpAt: string | null;
  emailSentAt: string | null;
  emailSendMode: string | null;
  emailResendId: string | null;
  emailRecipientActual: string | null;
  linkedinDmSentAt: string | null;
  linkedinDmMode: string | null;
  linkedinDmTarget: string | null;
  linkedinDmLog: string | null;
  followUp1SentAt: string | null;
  followUp2SentAt: string | null;
  repliedAt: string | null;
  replyIntent: string | null;
  replyOption: string | null;
  replyDraftSuggested: string | null;
  outreachLogs: DispatchLog[];

  createdAt: string;
  updatedAt: string;
}

export interface DiscoveryRunRecord {
  id: string;
  industry: string;
  subIndustry: string | null;
  cities: string;
  targetCount: number;
  minWorkers: number;
  businessSizePref: string;
  readinessPref: string;
  status: string;
  currentStep: number;
  stepSummary: string[];
  discoveredCount: number;
  duplicatesRemoved: number;
  qualifiedCount: number;
  rejectedCount: number;
  verifiedCount: number;
  scoredCount: number;
  enrichedCount: number;
  draftedCount: number;
  queuedCount: number;
  apiUsage: Record<string, number>;
  stageStatuses: Record<string, StageStatusRecord>;
  retryLog: RetryLogEntry[];
  estimatedApiCostUsd: number;
  error: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface DiscoveredBusiness {
  dedupeKey: string;
  companyName: string;
  website: string | null;
  mapsUrl: string | null;
  city: string;
  businessType: string;
  address: string | null;
  phone: string | null;
  rating: number | null;
  reviewCount: number | null;
  verifiedBranches: number;
  estimatedBranches: number;
  businessStructure: BusinessStructure;
  centralizedManagement: boolean;
  multiSitePotential: boolean;
  siteSignals: string;
  sourceUrl: string;
  snippet: string;
}

export interface RejectedLeadRecord {
  id: string;
  companyName: string;
  website: string | null;
  mapsUrl: string | null;
  city: string;
  businessType: string;
  sourceUrl: string;
  rejectionReason: string;
  stage: "discovery" | "scoring" | "enrichment" | "human_review";
  score?: number;
}

export interface SimulatedReplyResult {
  replyOption: string;
  intent:
    | "positive_interested"
    | "positive_more_info"
    | "positive_whatsapp"
    | "positive_callback"
    | "declined"
    | "ooo"
    | "no_response";
  intentLabel: string;
  cadenceStatusLabel: string;
  shouldStopCadence: boolean;
  nextPipelineStage: PipelineStage;
  suggestedReply: string;
  at: string;
}

export interface AnalyticsSummary {
  discovered: number;
  duplicatesRemoved: number;
  qualified: number;
  disqualified: number;
  verifiedBusinesses: number;
  verifiedDecisionMakers: number;
  verifiedEmails: number;
  highConfidenceLeads: number;
  outreachReadyLeads: number;
  messagesSent: number;
  messagesFailed: number;
  repliesReceived: number;
  interestedProspects: number;
  followUpsScheduled: number;
  needsHumanIntervention: number;
  funnel: { stage: PipelineStage; label: string; count: number }[];
}

export interface MondayActionItem {
  leadId: string;
  priorityRank: number;
  actionScore: number;
  companyName: string;
  city: string;
  businessType: string;
  businessFitScore: number;
  evidenceConfidenceScore: number;
  confidenceLevel: ConfidenceLevel;
  deploymentReadiness: ReadinessClass;
  primaryDecisionMaker: string;
  whyWorthApproaching: string;
  mainRiskOrMissingInfo: string;
  recommendedNextAction: string;
  suggestedOutreachChannel: FirstChannel;
  rankingExplanation: string;
  inPriorityList: boolean;
  isContacted: boolean;
}

export interface DeploymentOpportunityReport {
  leadId: string;
  companyName: string;
  summary: string;
  threeStrongestReasons: string[];
  mostUsefulHandsOnTasks: string[];
  estimatedEligibleWorkers: {
    estimatedTotalWorkers: number;
    eligibleWorkers: number;
    backingNote: string;
    isEstimate: true;
  };
  potentialDeploymentAdvantages: string[];
  likelyOperationalObstacles: string[];
  decisionMakingComplexity: string;
  missingInformation: string[];
  recommendedPitch: string;
  recommendedNextAction: string;
}

export interface LeadComparisonMetricRow {
  key: string;
  label: string;
  values: {
    leadId: string;
    display: string;
    detail?: string;
    isVerifiedFact?: boolean;
  }[];
  strongestLeadIds: string[];
  note?: string;
}

export interface LeadComparisonResult {
  leads: LeadRecord[];
  rows: LeadComparisonMetricRow[];
  universalWinnerAllowed: boolean;
  universalWinnerNote: string;
}

export interface ApiProviderUsage {
  provider: "serper" | "native_email" | "zerobounce" | "gemini" | "resend" | "linkedin" | "database";
  label: string;
  requests: number;
  successes: number;
  failures: number;
  retries: number;
  avgDurationMs: number;
  creditsUsed: number;
  actualCostUsd: number | null;
  estimatedCostUsd: number;
  costBasis: "actual" | "estimated" | "free";
  pricingNote: string;
}

export interface ApiUsageReport {
  isLiveTelemetry: boolean;
  providers: ApiProviderUsage[];
  totals: {
    totalRequests: number;
    totalSuccesses: number;
    totalFailures: number;
    totalRetries: number;
    avgDurationMs: number;
    actualCostUsd: number | null;
    estimatedCostUsd: number;
  };
  unitEconomics: {
    discoveredBusinesses: number;
    qualifiedBusinesses: number;
    verifiedContacts: number;
    costPerDiscoveredUsd: number | null;
    costPerQualifiedUsd: number | null;
    costPerVerifiedContactUsd: number | null;
    costBasis: "estimated";
  };
}

export interface IntegrationHealthItem {
  provider: "serper" | "native_email" | "zerobounce" | "gemini" | "resend" | "database" | "linkedin";
  label: string;
  configured: boolean;
  status: "Connected (Verified)" | "Configured (Untested)" | "Missing Configuration" | "Degraded / Error";
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  errorDetail: string | null;
  testSupported: boolean;
  testNote: string;
}

export interface SecondIndustryValidationReport {
  industry: string;
  cities: string;
  isDemoDataset: true;
  disclaimer: string;
  totalDiscovered: number;
  totalQualified: number;
  businesses: {
    id: string;
    rank: number;
    companyName: string;
    city: string;
    handsOnTasks: string;
    primaryContact: string;
    verificationStatus: ContactVerifyStatus;
    confidenceScore: number;
    readinessClass: ReadinessClass;
    privacyFlags: string[];
  }[];
  rejected: {
    companyName: string;
    businessType: string;
    rejectionReason: string;
    stage: string;
  }[];
}

export type LearnedRuleCategory =
  | "rejected_business_type"
  | "preferred_title"
  | "worker_adjustment"
  | "task_preference";

export interface LearnedRuleRecord {
  id: string;
  ruleKey: string;
  category: LearnedRuleCategory;
  industry: string;
  pattern: string;
  title: string;
  instruction: string;
  sourceCompany: string | null;
  sourceReason: string | null;
  occurrences: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}
