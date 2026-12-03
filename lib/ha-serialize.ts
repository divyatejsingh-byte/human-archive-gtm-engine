import type { Lead, LeadAuditLog } from "@prisma/client";
import type { FirstChannel, Priority } from "@/config/human-archive";
import { parseJSON } from "./db";
import { computeDeploymentEconomics } from "./ha-economics";
import type {
  BusinessStructure,
  ConfidenceBreakdown,
  ConfidenceLevel,
  ContactVerifyStatus,
  DispatchLog,
  EvidenceItem,
  LeadRecord,
  PipelineStage,
  ReadinessClass,
  ScoreBreakdown,
  ValueProposition,
} from "./ha-types";

export function serializeLead(row: Lead & { auditLogs?: LeadAuditLog[] }): LeadRecord {
  const fallbackEcon = computeDeploymentEconomics(row.approxWorkers);
  const estimatedRecordingHours =
    row.estimatedRecordingHours > 0 ? row.estimatedRecordingHours : fallbackEcon.estimatedRecordingHours;
  const estimatedSitePayoutINR =
    row.estimatedSitePayoutINR > 0 ? row.estimatedSitePayoutINR : fallbackEcon.illustrativeSitePayoutINR;

  return {
    id: row.id,
    runId: row.runId,
    dedupeKey: row.dedupeKey,
    rank: row.rank,

    companyName: row.companyName,
    website: row.website,
    mapsUrl: row.mapsUrl,
    companyWebsiteDisplay: row.companyWebsiteDisplay,
    businessType: row.businessType,
    industry: row.industry,
    city: row.city,
    cityAndSites: row.cityAndSites,
    siteSignals: row.siteSignals,
    reviewCount: row.reviewCount,
    rating: row.rating,
    phone: row.phone,
    address: row.address,

    verifiedBranches: row.verifiedBranches,
    estimatedBranches: row.estimatedBranches,
    businessStructure: (row.businessStructure as BusinessStructure) || "independent",
    centralizedManagement: row.centralizedManagement,
    multiSitePotential: row.multiSitePotential,

    approxWorkers: row.approxWorkers,
    estimatedRecordingHours,
    estimatedSitePayoutINR,
    handsOnWork: row.handsOnWork,
    whyThisCompany: row.whyThisCompany,

    totalScore: row.totalScore,
    scoreTaskRichness: row.scoreTaskRichness,
    scoreSiteScale: row.scoreSiteScale,
    scoreDecisionSpeed: row.scoreDecisionSpeed,
    scoreContactVerif: row.scoreContactVerif,
    scoreBreakdown: parseJSON<ScoreBreakdown | null>(row.scoreBreakdownJson, null),

    confidenceScore: row.confidenceScore,
    confidenceLevel: (row.confidenceLevel as ConfidenceLevel) || "Medium",
    confidenceBreakdown: parseJSON<ConfidenceBreakdown | null>(row.confidenceBreakdownJson, null),

    readinessScore: row.readinessScore,
    readinessClass: (row.readinessClass as ReadinessClass) || "HIGH POTENTIAL – NEEDS CONVERSATION",
    readinessReason: row.readinessReason,

    valueProp: parseJSON<ValueProposition | null>(row.valuePropJson, null),
    evidenceItems: parseJSON<EvidenceItem[]>(row.evidenceItemsJson, []),
    privacyFlags: parseJSON<string[]>(row.privacyFlagsJson, []),

    personToContact: row.personToContact,
    primaryName: row.primaryName,
    primaryTitle: row.primaryTitle,
    primaryEmail: row.primaryEmail,
    primaryEmailStatus: row.primaryEmailStatus,
    primaryLinkedin: row.primaryLinkedin,
    primaryVerifyStatus: (row.primaryVerifyStatus as ContactVerifyStatus) || "Not found",
    primaryAuthorityEvidence: row.primaryAuthorityEvidence,
    primarySource: row.primarySource,

    backupContact: row.backupContact,
    backupName: row.backupName,
    backupTitle: row.backupTitle,
    backupEmail: row.backupEmail,
    backupLinkedin: row.backupLinkedin,
    backupVerifyStatus: (row.backupVerifyStatus as ContactVerifyStatus) || "Not found",
    backupSource: row.backupSource,

    source: row.source,
    firstChannel: (row.firstChannel as FirstChannel) || "Email",
    outreachSubject: row.outreachSubject,
    openingOutreach: row.openingOutreach,
    priority: (row.priority as Priority) || "Medium",

    checkedByYou: row.checkedByYou,
    editedByHand: row.editedByHand,
    pipelineStage: (row.pipelineStage as PipelineStage) || "discovered",
    humanConfirmedBusiness: row.humanConfirmedBusiness,
    humanConfirmedContact: row.humanConfirmedContact,
    humanDisqualified: row.humanDisqualified,
    inPriorityList: row.inPriorityList,
    humanNotes: row.humanNotes,
    originalSnapshot: parseJSON<Record<string, unknown> | null>(row.originalSnapshotJson, null),
    auditLogs: (row.auditLogs ?? []).map((a) => ({
      id: a.id,
      field: a.field,
      previousValue: a.previousValue,
      updatedValue: a.updatedValue,
      reason: a.reason,
      createdAt: a.createdAt.toISOString(),
    })),

    cadenceStatus: (row.cadenceStatus as LeadRecord["cadenceStatus"]) || "ready",
    cadenceStep: row.cadenceStep,
    nextFollowUpAt: row.nextFollowUpAt ? row.nextFollowUpAt.toISOString() : null,
    emailSentAt: row.emailSentAt ? row.emailSentAt.toISOString() : null,
    emailSendMode: row.emailSendMode,
    emailResendId: row.emailResendId,
    emailRecipientActual: row.emailRecipientActual,
    linkedinDmSentAt: row.linkedinDmSentAt ? row.linkedinDmSentAt.toISOString() : null,
    linkedinDmMode: row.linkedinDmMode,
    linkedinDmTarget: row.linkedinDmTarget,
    linkedinDmLog: row.linkedinDmLog,
    followUp1SentAt: row.followUp1SentAt ? row.followUp1SentAt.toISOString() : null,
    followUp2SentAt: row.followUp2SentAt ? row.followUp2SentAt.toISOString() : null,
    repliedAt: row.repliedAt ? row.repliedAt.toISOString() : null,
    replyIntent: row.replyIntent,
    replyOption: row.replyOption,
    replyDraftSuggested: row.replyDraftSuggested,
    outreachLogs: parseJSON<DispatchLog[]>(row.outreachLogs, []),

    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
