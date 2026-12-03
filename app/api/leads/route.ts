import { NextResponse } from "next/server";
import { db, parseJSON } from "@/lib/db";
import { listLearnedRules } from "@/lib/ha-learning";
import { getDailyOutreachCounts } from "@/lib/ha-outreach";
import { serializeLead } from "@/lib/ha-serialize";
import { getAppSettings } from "@/lib/ha-settings";
import type { AnalyticsSummary, PipelineStage, RejectedLeadRecord, RetryLogEntry, StageStatusRecord } from "@/lib/ha-types";

export const dynamic = "force-dynamic";

function computeAnalyticsFromLeads(
  leads: ReturnType<typeof serializeLead>[],
  duplicatesRemoved = 0,
  disqualifiedFiltered = 0,
): AnalyticsSummary {
  const stageCounts: Record<PipelineStage, number> = {
    discovered: 0,
    qualified: 0,
    verified: 0,
    outreach_ready: 0,
    contacted: 0,
    replied: 0,
    interested: 0,
    meeting: 0,
    deployment_opportunity: 0,
    disqualified: 0,
  };

  let qualified = 0;
  let disqualified = disqualifiedFiltered;
  let verifiedBusinesses = 0;
  let verifiedDecisionMakers = 0;
  let verifiedEmails = 0;
  let highConfidenceLeads = 0;
  let outreachReadyLeads = 0;
  let messagesSent = 0;
  let messagesFailed = 0;
  let repliesReceived = 0;
  let interestedProspects = 0;
  let followUpsScheduled = 0;
  let needsHumanIntervention = 0;

  for (const l of leads) {
    stageCounts[l.pipelineStage] = (stageCounts[l.pipelineStage] ?? 0) + 1;

    if (l.humanDisqualified || l.readinessClass === "DISQUALIFIED" || l.pipelineStage === "disqualified") {
      disqualified++;
    } else if (l.totalScore >= 50) {
      qualified++;
    }

    if (l.humanConfirmedBusiness || l.website || l.mapsUrl) verifiedBusinesses++;
    if (l.primaryVerifyStatus === "Verified" || l.humanConfirmedContact) verifiedDecisionMakers++;
    if (l.primaryEmail) verifiedEmails++;
    if (l.confidenceLevel === "High") highConfidenceLeads++;
    if (l.pipelineStage === "outreach_ready" || (l.totalScore >= 50 && (l.primaryEmail || l.primaryLinkedin || l.phone))) {
      outreachReadyLeads++;
    }

    for (const log of l.outreachLogs) {
      if (log.status === "sent" && log.channel !== "system") messagesSent++;
      if (log.status === "error") messagesFailed++;
    }

    if (l.repliedAt || l.cadenceStatus === "replied") repliesReceived++;
    if (l.pipelineStage === "interested" || l.pipelineStage === "meeting" || l.pipelineStage === "deployment_opportunity" || (l.replyIntent?.startsWith("positive_") ?? false)) {
      interestedProspects++;
    }
    if (l.cadenceStatus === "active" && l.nextFollowUpAt) followUpsScheduled++;
    if (l.confidenceLevel === "Low" || !l.checkedByYou || l.privacyFlags.length > 0 && !l.humanConfirmedBusiness) {
      needsHumanIntervention++;
    }
  }

  return {
    discovered: leads.length,
    duplicatesRemoved,
    qualified,
    disqualified,
    verifiedBusinesses,
    verifiedDecisionMakers,
    verifiedEmails,
    highConfidenceLeads,
    outreachReadyLeads,
    messagesSent,
    messagesFailed,
    repliesReceived,
    interestedProspects,
    followUpsScheduled,
    needsHumanIntervention,
    funnel: [
      { stage: "discovered", label: "Discovered", count: leads.length },
      { stage: "qualified", label: "Qualified", count: qualified },
      { stage: "verified", label: "Verified", count: verifiedBusinesses },
      { stage: "outreach_ready", label: "Outreach Ready", count: outreachReadyLeads },
      { stage: "contacted", label: "Contacted", count: leads.filter((l) => !!l.emailSentAt || !!l.linkedinDmSentAt).length },
      { stage: "replied", label: "Replied", count: repliesReceived },
      { stage: "interested", label: "Interested", count: interestedProspects },
      { stage: "meeting", label: "Meeting", count: stageCounts.meeting },
      { stage: "deployment_opportunity", label: "Deployment Opportunity", count: stageCounts.deployment_opportunity },
    ],
  };
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const runId = searchParams.get("runId");

  const [rows, runs, daily, settings, learnedRules] = await Promise.all([
    db.lead.findMany({
      where: runId ? { runId } : undefined,
      include: { auditLogs: { orderBy: { createdAt: "desc" }, take: 30 } },
      orderBy: [{ rank: "asc" }, { totalScore: "desc" }],
    }),
    db.discoveryRun.findMany({
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
    getDailyOutreachCounts().catch(() => ({ emailsToday: 0, emailCap: 25, dmsToday: 0, dmCap: 15 })),
    getAppSettings(),
    listLearnedRules(50).catch(() => []),
  ]);

  const activeRun = runId ? runs.find((r) => r.id === runId) : runs[0];
  const rejectedLeads = activeRun ? parseJSON<RejectedLeadRecord[]>(activeRun.rejectedLeadsJson, []) : [];
  const leads = rows.map(serializeLead);
  const totalDupes = activeRun ? activeRun.duplicatesRemoved : runs.reduce((a, r) => a + r.duplicatesRemoved, 0);
  const analytics = computeAnalyticsFromLeads(leads, totalDupes, rejectedLeads.length);

  return NextResponse.json({
    leads,
    rejectedLeads,
    runs: runs.map((r) => ({
      id: r.id,
      industry: r.industry,
      subIndustry: r.subIndustry,
      cities: r.cities,
      targetCount: r.targetCount,
      minWorkers: r.minWorkers,
      businessSizePref: r.businessSizePref,
      readinessPref: r.readinessPref,
      status: r.status,
      currentStep: r.currentStep,
      stepSummary: parseJSON<string[]>(r.stepSummary, []),
      discoveredCount: r.discoveredCount,
      duplicatesRemoved: r.duplicatesRemoved,
      qualifiedCount: r.qualifiedCount,
      rejectedCount: r.rejectedCount,
      verifiedCount: r.verifiedCount,
      scoredCount: r.scoredCount,
      enrichedCount: r.enrichedCount,
      draftedCount: r.draftedCount,
      queuedCount: r.queuedCount,
      apiUsage: parseJSON<Record<string, number>>(r.apiUsageJson, {}),
      stageStatuses: parseJSON<Record<string, StageStatusRecord>>(r.stageStatusesJson, {}),
      retryLog: parseJSON<RetryLogEntry[]>(r.retryLogJson, []),
      estimatedApiCostUsd: r.estimatedApiCostUsd,
      error: r.error,
      completedAt: r.completedAt ? r.completedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    })),
    daily,
    settings,
    analytics,
    learnedRules,
  });
}
