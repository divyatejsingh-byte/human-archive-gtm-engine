import { NextResponse } from "next/server";
import { NO_BACKUP_TEXT, priorityFromScore } from "@/config/human-archive";
import { getIndustryProfile } from "@/config/industries";
import { db, parseJSON } from "@/lib/db";
import { enrichDualContacts } from "@/lib/ha-contacts";
import { discoverRealBusinesses } from "@/lib/ha-discover";
import { computeDeploymentEconomics, parseWorkerCount } from "@/lib/ha-economics";
import {
  buildValueProposition,
  computeDeploymentReadiness,
  computeEvidenceConfidence,
  derivePipelineStage,
  type IntelligenceInput,
} from "@/lib/ha-intelligence";
import { draftPlainLanguageOutreach } from "@/lib/ha-outreach";
import { getTopActiveLearnedRules } from "@/lib/ha-learning";
import { scoreBusinessForHumanArchive } from "@/lib/ha-score";
import { serializeLead } from "@/lib/ha-serialize";
import { getAppSettings } from "@/lib/ha-settings";
import type {
  BusinessStructure,
  ContactVerifyStatus,
  PipelineStageStatus,
  RejectedLeadRecord,
  RetryLogEntry,
  ScoreBreakdown,
  StageStatusRecord,
} from "@/lib/ha-types";
import { agentRunRequestSchema } from "@/lib/ha-validation";

function initialStageStatuses(): Record<string, StageStatusRecord> {
  const now = new Date().toISOString();
  return {
    discover: { status: "Running", updatedAt: now, attempts: 1 },
    score: { status: "Pending", updatedAt: now, attempts: 0 },
    enrich: { status: "Pending", updatedAt: now, attempts: 0 },
    draft: { status: "Pending", updatedAt: now, attempts: 0 },
    queue: { status: "Pending", updatedAt: now, attempts: 0 },
  };
}

function nextStageMap(
  current: Record<string, StageStatusRecord>,
  stage: "discover" | "score" | "enrich" | "draft" | "queue",
  status: PipelineStageStatus,
  detail: string,
  error?: string,
  isRetry = false,
): { stageStatuses: Record<string, StageStatusRecord>; retryEntry?: RetryLogEntry } {
  const prev = current[stage];
  const now = new Date().toISOString();
  const attempts = (prev?.attempts ?? 0) + 1;
  const stageStatuses: Record<string, StageStatusRecord> = {
    ...initialStageStatuses(),
    ...current,
    [stage]: { status, detail, updatedAt: now, attempts, error },
  };
  const retryEntry: RetryLogEntry | undefined = isRetry
    ? {
        stage,
        attemptedAt: now,
        previousStatus: prev?.status ?? "Failed",
        outcome: status,
        note: detail,
      }
    : undefined;
  return { stageStatuses, retryEntry };
}

export const maxDuration = 300;
export const dynamic = "force-dynamic";

async function mapPool<T, R>(items: T[], concurrency: number, fn: (item: T, idx: number) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIdx = 0;
  const worker = async () => {
    while (nextIdx < items.length) {
      const i = nextIdx++;
      results[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
  return results;
}

function mergeRejectedLeads(existing: RejectedLeadRecord[], additions: RejectedLeadRecord[]): RejectedLeadRecord[] {
  const merged = [...existing];
  const seen = new Set(merged.map((r) => `${r.companyName.toLowerCase()}|${r.rejectionReason}`));
  for (const item of additions) {
    if (merged.length >= 25) break;
    const key = `${item.companyName.toLowerCase()}|${item.rejectionReason}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }
  return merged.slice(0, 25);
}

async function rerankRunLeads(runId: string) {
  const leads = await db.lead.findMany({
    where: { runId },
    orderBy: [{ totalScore: "desc" }, { readinessScore: "desc" }, { reviewCount: "desc" }, { createdAt: "asc" }],
  });
  await db.$transaction(
    leads.map((l, idx) =>
      db.lead.update({
        where: { id: l.id },
        data: { rank: idx + 1 },
      }),
    ),
  );
  return db.lead.findMany({
    where: { runId },
    include: { auditLogs: { orderBy: { createdAt: "desc" }, take: 20 } },
    orderBy: { rank: "asc" },
  });
}

/**
 * Industry-agnostic autonomous BD agent pipeline:
 * 1. discover -> Multi-source Google Maps + Organic + IndiaMART + 5-signal deduplication + Branch Intelligence
 * 2. score    -> Business Fit (0-100) + Evidence Confidence (0-100) + Deployment Readiness + Value Prop + Economics
 * 3. enrich   -> Structure-aware Primary & Backup Contacts + Authority Verification + Re-rank
 * 4. draft    -> Personalised plain-language ~5-line outreach
 * 5. queue    -> Safe-Mode Dispatch & Follow-Up Queue + permanent originalSnapshot + Run History metrics
 */
export async function POST(req: Request) {
  try {
    const raw = await req.json().catch(() => ({}));
    const parsed = agentRunRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid request payload" }, { status: 400 });
    }
    const body = parsed.data;
    const settings = await getAppSettings();

    // ---- STEP 1: DISCOVER REAL BUSINESSES ----
    if (body.action === "discover") {
      const industry = (body.industry || settings.defaultIndustry).trim();
      const subIndustry = body.subIndustry?.trim() || null;
      const cities = (body.cities && body.cities.length > 0 ? body.cities : settings.defaultCities.split(",").map((s) => s.trim()))
        .map((c) => c.trim())
        .filter(Boolean);
      const targetCount = body.targetCount ?? settings.defaultTargetCount;
      const minWorkers = body.minWorkers ?? settings.minWorkerThreshold;
      const businessSizePref = body.businessSizePref ?? "any";
      const readinessPref = body.readinessPref ?? "any";
      const profile = getIndustryProfile(industry);

      const run = await db.discoveryRun.create({
        data: {
          industry,
          subIndustry,
          cities: cities.join(", "),
          targetCount,
          minWorkers,
          businessSizePref,
          readinessPref,
          status: "running",
          currentStep: 1,
          stageStatusesJson: JSON.stringify(initialStageStatuses()),
          stepSummary: JSON.stringify([`Started discovery for ${industry}${subIndustry ? ` (${subIndustry})` : ""} in ${cities.join(", ")} (target ${targetCount})`]),
        },
      });

      try {
        const learnedRules = await getTopActiveLearnedRules(industry, 10).catch(() => []);
        const { businesses, rejectedLeads, duplicatesRemoved, queriesRun, partialErrors } = await discoverRealBusinesses({
          industry,
          subIndustry: subIndustry ?? undefined,
          cities,
          targetCount,
          minWorkers,
          businessSizePref,
          learnedRules,
        });

        if (businesses.length === 0) {
          await db.discoveryRun.update({
            where: { id: run.id },
            data: {
              status: "failed",
              rejectedCount: rejectedLeads.length,
              rejectedLeadsJson: JSON.stringify(rejectedLeads),
              error: "No real businesses returned from Serper for these queries.",
              completedAt: new Date(),
            },
          });
          return NextResponse.json(
            { error: "Serper returned 0 verified businesses for this query. Try broadening the city or industry phrasing." },
            { status: 404 },
          );
        }

        const savedIds: string[] = [];
        for (let i = 0; i < businesses.length; i++) {
          const b = businesses[i];
          const websiteOrMaps = b.website || b.mapsUrl || "";
          const companyWebsiteDisplay = websiteOrMaps ? `${b.companyName} — ${websiteOrMaps}` : b.companyName;

          const row = await db.lead.upsert({
            where: { dedupeKey: b.dedupeKey },
            create: {
              runId: run.id,
              dedupeKey: b.dedupeKey,
              rank: i + 1,
              companyName: b.companyName,
              website: b.website,
              mapsUrl: b.mapsUrl,
              companyWebsiteDisplay,
              businessType: b.businessType,
              industry,
              city: b.city,
              cityAndSites: `${b.city} (${b.verifiedBranches > 0 ? `${b.verifiedBranches} verified site${b.verifiedBranches > 1 ? "s" : ""}` : "pending site analysis"})`,
              siteSignals: b.siteSignals,
              reviewCount: b.reviewCount,
              rating: b.rating,
              phone: b.phone,
              address: b.address,
              verifiedBranches: b.verifiedBranches,
              estimatedBranches: b.estimatedBranches,
              businessStructure: b.businessStructure,
              centralizedManagement: b.centralizedManagement,
              multiSitePotential: b.multiSitePotential,
              approxWorkers: "Estimating...",
              handsOnWork: "Analyzing hands-on tasks...",
              whyThisCompany: "Scoring fit...",
              privacyFlagsJson: JSON.stringify(profile.privacyAndComplianceFlags),
              personToContact: "Searching LinkedIn, Website & DNS MX...",
              backupContact: NO_BACKUP_TEXT,
              source: b.sourceUrl,
              firstChannel: "Email",
              openingOutreach: "Drafting...",
              priority: "Medium",
              pipelineStage: "discovered",
              checkedByYou: false,
              editedByHand: "No",
              cadenceStatus: "ready",
              cadenceStep: 0,
            },
            update: {
              runId: run.id,
              companyName: b.companyName,
              website: b.website ?? undefined,
              mapsUrl: b.mapsUrl ?? undefined,
              companyWebsiteDisplay,
              businessType: b.businessType,
              industry,
              city: b.city,
              siteSignals: b.siteSignals,
              reviewCount: b.reviewCount ?? undefined,
              rating: b.rating ?? undefined,
              phone: b.phone ?? undefined,
              address: b.address ?? undefined,
              verifiedBranches: b.verifiedBranches,
              estimatedBranches: b.estimatedBranches,
              businessStructure: b.businessStructure,
              centralizedManagement: b.centralizedManagement,
              multiSitePotential: b.multiSitePotential,
              privacyFlagsJson: JSON.stringify(profile.privacyAndComplianceFlags),
              source: b.sourceUrl,
              checkedByYou: false,
              editedByHand: "No",
            },
          });
          savedIds.push(row.id);
        }

        const apiUsage = { serperQueries: queriesRun.length, partialErrors: partialErrors.length };
        const estimatedApiCostUsd = Math.round(queriesRun.length * 0.001 * 1000) / 1000;
        const summary = [
          `1. Discovered ${savedIds.length} unique real businesses (${duplicatesRemoved} duplicates removed, ${rejectedLeads.length} filtered out) across ${queriesRun.length} queries.`,
        ];
        if (partialErrors.length > 0) summary.push(`Warning: ${partialErrors.length} discovery query errors handled gracefully.`);

        const discoverStatus: PipelineStageStatus = partialErrors.length > 0 ? "Partially Completed" : "Completed";
        const { stageStatuses } = nextStageMap(
          initialStageStatuses(),
          "discover",
          discoverStatus,
          `${savedIds.length} discovered (${duplicatesRemoved} dupes removed)${partialErrors.length ? ` · ${partialErrors.length} query warnings` : ""}`,
          partialErrors.length ? partialErrors.slice(0, 3).join(" | ") : undefined,
        );

        await db.discoveryRun.update({
          where: { id: run.id },
          data: {
            currentStep: 2,
            discoveredCount: savedIds.length,
            duplicatesRemoved,
            rejectedCount: rejectedLeads.length,
            rejectedLeadsJson: JSON.stringify(rejectedLeads),
            apiUsageJson: JSON.stringify(apiUsage),
            stageStatusesJson: JSON.stringify(stageStatuses),
            estimatedApiCostUsd,
            stepSummary: JSON.stringify(summary),
            error: partialErrors.length ? partialErrors.slice(0, 3).join(" | ") : null,
          },
        });

        const leads = await db.lead.findMany({
          where: { runId: run.id },
          include: { auditLogs: { orderBy: { createdAt: "desc" }, take: 20 } },
          orderBy: { rank: "asc" },
        });
        return NextResponse.json({
          ok: true,
          runId: run.id,
          discoveredCount: savedIds.length,
          duplicatesRemoved,
          rejectedLeads,
          queriesRun,
          partialErrors,
          stageStatuses,
          leads: leads.map(serializeLead),
        });
      } catch (err) {
        const { stageStatuses } = nextStageMap(
          initialStageStatuses(),
          "discover",
          "Failed",
          "Discovery failed",
          (err as Error).message,
        );
        await db.discoveryRun.update({
          where: { id: run.id },
          data: {
            status: "failed",
            stageStatusesJson: JSON.stringify(stageStatuses),
            error: (err as Error).message,
            completedAt: new Date(),
          },
        });
        return NextResponse.json({ error: (err as Error).message }, { status: 400 });
      }
    }

    const runId = body.runId;
    if (!runId) return NextResponse.json({ error: "runId is required" }, { status: 400 });
    const run = await db.discoveryRun.findUnique({ where: { id: runId } });
    if (!run) return NextResponse.json({ error: "Discovery run not found" }, { status: 404 });

    const runLeads = await db.lead.findMany({ where: { runId }, orderBy: { rank: "asc" } });
    const prevStageStatuses = parseJSON<Record<string, StageStatusRecord>>(run.stageStatusesJson, initialStageStatuses());
    const prevRetryLog = parseJSON<RetryLogEntry[]>(run.retryLogJson, []);
    const isRetry = !!body.isRetry;

    // ---- STEP 2: DUAL SCORING, READINESS, VALUE PROP & ECONOMICS ----
    if (body.action === "score") {
      const scoreRejections: RejectedLeadRecord[] = [];
      const scoreWarnings: string[] = [];
      let qualifiedCount = 0;
      const learnedRules = await getTopActiveLearnedRules(run.industry, 10).catch(() => []);

      await mapPool(runLeads, 4, async (lead) => {
        const scored = await scoreBusinessForHumanArchive(
          {
            companyName: lead.companyName,
            businessType: lead.businessType,
            industry: lead.industry,
            city: lead.city,
            website: lead.website,
            mapsUrl: lead.mapsUrl,
            siteSignals: lead.siteSignals || "",
            source: lead.source,
            reviewCount: lead.reviewCount,
            rating: lead.rating,
            address: lead.address,
            phone: lead.phone,
            verifiedBranches: lead.verifiedBranches,
            estimatedBranches: lead.estimatedBranches,
            businessStructure: (lead.businessStructure as BusinessStructure) || "independent",
            centralizedManagement: lead.centralizedManagement,
            multiSitePotential: lead.multiSitePotential,
            primaryName: lead.primaryName,
            primaryTitle: lead.primaryTitle,
            primaryEmail: lead.primaryEmail,
            primaryLinkedin: lead.primaryLinkedin,
            primaryVerifyStatus: (lead.primaryVerifyStatus as ContactVerifyStatus) || "Not found",
            backupName: lead.backupName,
          },
          settings,
          learnedRules,
        );

        if (scored.aiAttempted && scored.usedFallback && scored.fallbackReason) {
          scoreWarnings.push(`${lead.companyName}: Gemini fallback (${scored.fallbackReason})`);
        }

        const workers = parseWorkerCount(scored.approxWorkers);
        const isDisqualified = scored.readinessClass === "DISQUALIFIED" || workers < run.minWorkers;
        if (!isDisqualified && scored.totalScore >= 50) qualifiedCount++;

        const stage = derivePipelineStage({
          humanDisqualified: lead.humanDisqualified,
          readinessClass: scored.readinessClass,
          totalScore: scored.totalScore,
          humanConfirmedBusiness: lead.humanConfirmedBusiness,
          humanConfirmedContact: lead.humanConfirmedContact,
          primaryVerifyStatus: (lead.primaryVerifyStatus as ContactVerifyStatus) || "Not found",
          emailSentAt: lead.emailSentAt ? lead.emailSentAt.toISOString() : null,
          linkedinDmSentAt: lead.linkedinDmSentAt ? lead.linkedinDmSentAt.toISOString() : null,
          repliedAt: lead.repliedAt ? lead.repliedAt.toISOString() : null,
          replyIntent: lead.replyIntent,
          pipelineStage: lead.pipelineStage as never,
        });

        await db.lead.update({
          where: { id: lead.id },
          data: {
            businessType: scored.businessType,
            cityAndSites: scored.cityAndSites,
            approxWorkers: scored.approxWorkers,
            estimatedRecordingHours: scored.estimatedRecordingHours,
            estimatedSitePayoutINR: scored.estimatedSitePayoutINR,
            handsOnWork: scored.handsOnWork,
            whyThisCompany: scored.whyThisCompany,
            firstChannel: scored.firstChannel,
            totalScore: scored.totalScore,
            scoreTaskRichness: scored.scoreTaskRichness,
            scoreSiteScale: scored.scoreSiteScale,
            scoreDecisionSpeed: scored.scoreDecisionSpeed,
            scoreContactVerif: scored.scoreContactVerif,
            priority: scored.priority,
            scoreBreakdownJson: JSON.stringify(scored.scoreBreakdown),
            confidenceScore: scored.confidenceScore,
            confidenceLevel: scored.confidenceLevel,
            confidenceBreakdownJson: JSON.stringify(scored.confidenceBreakdown),
            readinessScore: scored.readinessScore,
            readinessClass: scored.readinessClass,
            readinessReason: scored.readinessReason,
            valuePropJson: JSON.stringify(scored.valueProp),
            evidenceItemsJson: JSON.stringify(scored.evidenceItems),
            privacyFlagsJson: JSON.stringify(scored.privacyFlags),
            pipelineStage: stage,
          },
        });

        if (isDisqualified) {
          scoreRejections.push({
            id: `rej-score-${lead.id}`,
            companyName: lead.companyName,
            website: lead.website,
            mapsUrl: lead.mapsUrl,
            city: lead.city,
            businessType: scored.businessType,
            sourceUrl: lead.source,
            rejectionReason:
              scored.scoreTaskRichness <= 14
                ? "Pure retail counter / desk office — low hands-on task richness"
                : `Estimated workers (${workers}) below minimum threshold (${run.minWorkers})`,
            stage: "scoring",
            score: scored.totalScore,
          });
        }
      });

      const ranked = await rerankRunLeads(runId);
      const summary = parseJSON<string[]>(run.stepSummary, []);
      summary.push(
        `${isRetry ? "[Retry] " : ""}2. Scored ${ranked.length} businesses (Fit 0–100 + Evidence Confidence + Deployment Readiness); ${qualifiedCount} qualified${scoreWarnings.length ? ` (${scoreWarnings.length} Gemini fallbacks)` : ""}.`,
      );
      const mergedRejected = mergeRejectedLeads(parseJSON<RejectedLeadRecord[]>(run.rejectedLeadsJson, []), scoreRejections);
      const apiUsage = parseJSON<Record<string, number>>(run.apiUsageJson, {});
      apiUsage.geminiScoringCalls = (apiUsage.geminiScoringCalls ?? 0) + ranked.length;

      const scoreStageStatus: PipelineStageStatus = scoreWarnings.length > 0 ? "Partially Completed" : "Completed";
      const scoreDetail = `Scored ${ranked.length} (${qualifiedCount} qualified)${scoreWarnings.length ? ` · ${scoreWarnings.length} used heuristic fallback` : ""}`;
      const { stageStatuses, retryEntry } = nextStageMap(
        prevStageStatuses,
        "score",
        scoreStageStatus,
        scoreDetail,
        scoreWarnings.length ? scoreWarnings[0] : undefined,
        isRetry,
      );
      const retryLog = retryEntry ? [...prevRetryLog, retryEntry] : prevRetryLog;

      await db.discoveryRun.update({
        where: { id: runId },
        data: {
          currentStep: Math.max(run.currentStep, 3),
          scoredCount: ranked.length,
          qualifiedCount,
          rejectedCount: mergedRejected.length,
          rejectedLeadsJson: JSON.stringify(mergedRejected),
          apiUsageJson: JSON.stringify(apiUsage),
          stageStatusesJson: JSON.stringify(stageStatuses),
          retryLogJson: JSON.stringify(retryLog),
          error: scoreWarnings.length ? scoreWarnings[0] : run.error,
          stepSummary: JSON.stringify(summary),
        },
      });

      return NextResponse.json({
        ok: true,
        runId,
        scoredCount: ranked.length,
        qualifiedCount,
        rejectedLeads: mergedRejected,
        partialErrors: scoreWarnings,
        stageStatuses,
        retryLog,
        leads: ranked.map(serializeLead),
      });
    }

    // ---- STEP 3: STRUCTURE-AWARE CONTACT INTELLIGENCE ----
    if (body.action === "enrich") {
      let withVerifiedPrimary = 0;
      let withVerifiedBackup = 0;
      const enrichRejections: RejectedLeadRecord[] = [];
      const enrichErrors: string[] = [];

      await mapPool(runLeads, 4, async (lead) => {
        let res;
        try {
          res = await enrichDualContacts({
            companyName: lead.companyName,
            website: lead.website,
            city: lead.city,
            phone: lead.phone,
            industry: lead.industry,
            businessStructure: (lead.businessStructure as BusinessStructure) || "independent",
          });
        } catch (err) {
          enrichErrors.push(`${lead.companyName}: ${(err as Error).message}`);
          return;
        }

        if (res.partialErrors.length > 0) enrichErrors.push(...res.partialErrors);
        if (res.primary) withVerifiedPrimary++;
        if (res.backup) withVerifiedBackup++;
        if (!res.primary && !lead.phone) {
          enrichRejections.push({
            id: `rej-enrich-${lead.id}`,
            companyName: lead.companyName,
            website: lead.website,
            mapsUrl: lead.mapsUrl,
            city: lead.city,
            businessType: lead.businessType,
            sourceUrl: lead.source,
            rejectionReason: "No verifiable decision-maker found",
            stage: "enrichment",
            score: lead.totalScore,
          });
        }

        const wContact = settings.weightContactVerif;
        let contactPts = lead.phone ? Math.round(wContact * 0.45) : Math.round(wContact * 0.2);
        let contactReason = lead.phone
          ? "No public LinkedIn/email verified; direct workshop phone available."
          : "No verified contact yet; recommend walk-in or Maps lookup.";
        if (res.primary) {
          if (res.primary.email && res.backup) {
            contactPts = wContact;
            contactReason = `Verified primary (${res.primary.name}) with email + verified backup (${res.backup.name}).`;
          } else if (res.primary.email || res.backup) {
            contactPts = Math.round(wContact * 0.87);
            contactReason = `Verified primary (${res.primary.name}) via ${res.primary.source}${res.backup ? ` + backup (${res.backup.name})` : ""}.`;
          } else {
            contactPts = Math.round(wContact * 0.73);
            contactReason = `LinkedIn contact (${res.primary.name}) located (${res.primaryVerifyStatus}).`;
          }
        }

        const newTotal = lead.scoreTaskRichness + lead.scoreSiteScale + lead.scoreDecisionSpeed + contactPts;
        const prevBreakdown = parseJSON<ScoreBreakdown | null>(lead.scoreBreakdownJson, null);
        if (prevBreakdown) {
          prevBreakdown.total = newTotal;
          prevBreakdown.criteria = prevBreakdown.criteria.map((c) =>
            c.id === "contactVerif" ? { ...c, points: contactPts, reason: contactReason } : c,
          );
        }

        const intelInput: IntelligenceInput = {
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
          businessStructure: (lead.businessStructure as BusinessStructure) || "independent",
          centralizedManagement: lead.centralizedManagement,
          multiSitePotential: lead.multiSitePotential,
          approxWorkers: lead.approxWorkers,
          handsOnWork: lead.handsOnWork,
          scoreTaskRichness: lead.scoreTaskRichness,
          scoreSiteScale: lead.scoreSiteScale,
          scoreDecisionSpeed: lead.scoreDecisionSpeed,
          scoreContactVerif: contactPts,
          primaryName: res.primary?.name ?? null,
          primaryTitle: res.primary?.title ?? null,
          primaryEmail: res.primary?.email ?? null,
          primaryLinkedin: res.primary?.linkedin ?? null,
          primaryVerifyStatus: res.primaryVerifyStatus,
          backupName: res.backup?.name ?? null,
        };

        const conf = computeEvidenceConfidence(intelInput, {
          highMin: settings.confidenceHighMin,
          mediumMin: settings.confidenceMediumMin,
        });
        const readiness = computeDeploymentReadiness(intelInput, run.minWorkers);
        const valueProp = buildValueProposition(intelInput);

        const bestChannel = res.primary?.email
          ? "Email"
          : res.primary?.linkedin
            ? "LinkedIn"
            : lead.phone
              ? "WhatsApp"
              : "Walk-in";

        const stage = derivePipelineStage({
          humanDisqualified: lead.humanDisqualified,
          readinessClass: readiness.readinessClass,
          totalScore: newTotal,
          humanConfirmedBusiness: lead.humanConfirmedBusiness,
          humanConfirmedContact: lead.humanConfirmedContact,
          primaryVerifyStatus: res.primaryVerifyStatus,
          emailSentAt: lead.emailSentAt ? lead.emailSentAt.toISOString() : null,
          linkedinDmSentAt: lead.linkedinDmSentAt ? lead.linkedinDmSentAt.toISOString() : null,
          repliedAt: lead.repliedAt ? lead.repliedAt.toISOString() : null,
          replyIntent: lead.replyIntent,
          pipelineStage: lead.pipelineStage as never,
        });

        await db.lead.update({
          where: { id: lead.id },
          data: {
            personToContact: res.personToContact,
            primaryName: res.primary?.name ?? null,
            primaryTitle: res.primary?.title ?? null,
            primaryEmail: res.primary?.email ?? null,
            primaryEmailStatus: res.primary?.emailStatus ?? null,
            primaryLinkedin: res.primary?.linkedin ?? null,
            primaryVerifyStatus: res.primaryVerifyStatus,
            primaryAuthorityEvidence: res.primaryAuthorityEvidence,
            primarySource: res.primarySource,
            backupContact: res.backupContact,
            backupName: res.backup?.name ?? null,
            backupTitle: res.backup?.title ?? null,
            backupEmail: res.backup?.email ?? null,
            backupLinkedin: res.backup?.linkedin ?? null,
            backupVerifyStatus: res.backupVerifyStatus,
            backupSource: res.backupSource,
            firstChannel: bestChannel,
            scoreContactVerif: contactPts,
            totalScore: newTotal,
            priority: priorityFromScore(newTotal),
            scoreBreakdownJson: prevBreakdown ? JSON.stringify(prevBreakdown) : lead.scoreBreakdownJson,
            confidenceScore: conf.score,
            confidenceLevel: conf.level,
            confidenceBreakdownJson: JSON.stringify(conf.breakdown),
            readinessScore: readiness.score,
            readinessClass: readiness.readinessClass,
            readinessReason: readiness.reason,
            valuePropJson: JSON.stringify(valueProp),
            evidenceItemsJson: JSON.stringify(conf.evidenceItems),
            pipelineStage: stage,
          },
        });
      });

      const ranked = await rerankRunLeads(runId);
      const summary = parseJSON<string[]>(run.stepSummary, []);
      summary.push(
        `${isRetry ? "[Retry] " : ""}3. Contact Intelligence: ${withVerifiedPrimary} primary contacts, ${withVerifiedBackup} verified backups${enrichErrors.length ? ` (${enrichErrors.length} partial lookup warnings)` : ""}.`,
      );
      const mergedRejected = mergeRejectedLeads(parseJSON<RejectedLeadRecord[]>(run.rejectedLeadsJson, []), enrichRejections);
      const apiUsage = parseJSON<Record<string, number>>(run.apiUsageJson, {});
      apiUsage.contactLookups = (apiUsage.contactLookups ?? 0) + ranked.length;

      const enrichStatus: PipelineStageStatus = enrichErrors.length > 0 ? "Partially Completed" : "Completed";
      const enrichDetail = `${withVerifiedPrimary} primary · ${withVerifiedBackup} backup${enrichErrors.length ? ` · ${enrichErrors.length} warnings` : ""}`;
      const { stageStatuses, retryEntry } = nextStageMap(
        prevStageStatuses,
        "enrich",
        enrichStatus,
        enrichDetail,
        enrichErrors[0],
        isRetry,
      );
      const retryLog = retryEntry ? [...prevRetryLog, retryEntry] : prevRetryLog;

      await db.discoveryRun.update({
        where: { id: runId },
        data: {
          currentStep: Math.max(run.currentStep, 4),
          enrichedCount: ranked.length,
          verifiedCount: withVerifiedPrimary,
          rejectedCount: mergedRejected.length,
          rejectedLeadsJson: JSON.stringify(mergedRejected),
          apiUsageJson: JSON.stringify(apiUsage),
          stageStatusesJson: JSON.stringify(stageStatuses),
          retryLogJson: JSON.stringify(retryLog),
          error: enrichErrors[0] ?? run.error,
          stepSummary: JSON.stringify(summary),
        },
      });

      return NextResponse.json({
        ok: true,
        runId,
        enrichedCount: ranked.length,
        withVerifiedPrimary,
        withVerifiedBackup,
        rejectedLeads: mergedRejected,
        partialErrors: enrichErrors,
        stageStatuses,
        retryLog,
        leads: ranked.map(serializeLead),
      });
    }

    // ---- STEP 4: PERSONALISED PLAIN-LANGUAGE OUTREACH ----
    if (body.action === "draft") {
      const draftErrors: string[] = [];
      await mapPool(runLeads, 5, async (lead) => {
        try {
          const draft = await draftPlainLanguageOutreach({
            companyName: lead.companyName,
            city: lead.city,
            businessType: lead.businessType,
            handsOnWork: lead.handsOnWork,
            primaryName: lead.primaryName,
            primaryTitle: lead.primaryTitle,
            businessStructure: lead.businessStructure,
            estimatedRecordingHours: lead.estimatedRecordingHours,
            estimatedSitePayoutINR: lead.estimatedSitePayoutINR,
          });

          await db.lead.update({
            where: { id: lead.id },
            data: {
              outreachSubject: draft.subject,
              openingOutreach: draft.body,
            },
          });
        } catch (err) {
          draftErrors.push(`${lead.companyName}: ${(err as Error).message}`);
        }
      });

      const ranked = await db.lead.findMany({
        where: { runId },
        include: { auditLogs: { orderBy: { createdAt: "desc" }, take: 20 } },
        orderBy: { rank: "asc" },
      });
      const summary = parseJSON<string[]>(run.stepSummary, []);
      summary.push(`${isRetry ? "[Retry] " : ""}4. Drafted personalised plain-language ~5-line opening outreach for ${ranked.length} ranked businesses.`);
      const draftStatus: PipelineStageStatus = draftErrors.length > 0 ? "Partially Completed" : "Completed";
      const { stageStatuses, retryEntry } = nextStageMap(
        prevStageStatuses,
        "draft",
        draftStatus,
        `Drafted ${ranked.length} copy kits${draftErrors.length ? ` · ${draftErrors.length} warnings` : ""}`,
        draftErrors[0],
        isRetry,
      );
      const retryLog = retryEntry ? [...prevRetryLog, retryEntry] : prevRetryLog;

      await db.discoveryRun.update({
        where: { id: runId },
        data: {
          currentStep: Math.max(run.currentStep, 5),
          draftedCount: ranked.length,
          stageStatusesJson: JSON.stringify(stageStatuses),
          retryLogJson: JSON.stringify(retryLog),
          stepSummary: JSON.stringify(summary),
        },
      });

      return NextResponse.json({
        ok: true,
        runId,
        draftedCount: ranked.length,
        partialErrors: draftErrors,
        stageStatuses,
        retryLog,
        leads: ranked.map(serializeLead),
      });
    }

    // ---- STEP 5: QUEUE & FREEZE ORIGINAL AI SNAPSHOT ----
    if (body.action === "queue") {
      await db.$transaction(
        runLeads.map((l) =>
          db.lead.update({
            where: { id: l.id },
            data: {
              cadenceStatus:
                l.cadenceStatus === "replied" || l.cadenceStatus === "stopped" || l.cadenceStatus === "active"
                  ? l.cadenceStatus
                  : "ready",
              cadenceStep: l.cadenceStep,
              originalSnapshotJson:
                l.originalSnapshotJson ??
                JSON.stringify({
                  companyName: l.companyName,
                  approxWorkers: l.approxWorkers,
                  handsOnWork: l.handsOnWork,
                  personToContact: l.personToContact,
                  totalScore: l.totalScore,
                  confidenceScore: l.confidenceScore,
                  readinessClass: l.readinessClass,
                  openingOutreach: l.openingOutreach,
                }),
            },
          }),
        ),
      );

      const summary = parseJSON<string[]>(run.stepSummary, []);
      summary.push(`${isRetry ? "[Retry] " : ""}5. Queued ${runLeads.length} leads into Safe-Mode Outreach & Follow-Up Cadence (original AI snapshot preserved).`);
      const { stageStatuses, retryEntry } = nextStageMap(
        prevStageStatuses,
        "queue",
        "Completed",
        `${runLeads.length} queued safely`,
        undefined,
        isRetry,
      );
      const retryLog = retryEntry ? [...prevRetryLog, retryEntry] : prevRetryLog;
      const anyPartial = Object.values(stageStatuses).some((s) => s.status === "Partially Completed" || s.status === "Failed");

      await db.discoveryRun.update({
        where: { id: runId },
        data: {
          status: run.error || anyPartial ? "partial" : "completed",
          currentStep: 5,
          queuedCount: runLeads.length,
          stageStatusesJson: JSON.stringify(stageStatuses),
          retryLogJson: JSON.stringify(retryLog),
          completedAt: new Date(),
          stepSummary: JSON.stringify(summary),
        },
      });

      const ranked = await db.lead.findMany({
        where: { runId },
        include: { auditLogs: { orderBy: { createdAt: "desc" }, take: 20 } },
        orderBy: { rank: "asc" },
      });
      return NextResponse.json({
        ok: true,
        runId,
        queuedCount: ranked.length,
        stageStatuses,
        retryLog,
        leads: ranked.map(serializeLead),
      });
    }

    return NextResponse.json({ error: `Unsupported action` }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
