import { z } from "zod";
import { FIRST_CHANNELS, PRIORITIES } from "@/config/human-archive";

export const agentRunRequestSchema = z.object({
  action: z.enum(["discover", "score", "enrich", "draft", "queue"]),
  runId: z.string().min(1).optional(),
  industry: z.string().min(1).max(120).optional(),
  subIndustry: z.string().max(120).optional(),
  cities: z.array(z.string().min(1).max(80)).max(15).optional(),
  targetCount: z.coerce.number().int().min(1).max(50).optional(),
  minWorkers: z.coerce.number().int().min(1).max(100).optional(),
  businessSizePref: z.enum(["any", "independent", "multi_branch", "large_facility"]).optional(),
  readinessPref: z.enum(["any", "ready_now", "high_potential"]).optional(),
  isRetry: z.boolean().optional(),
});

export const leadPatchSchema = z.object({
  checkedByYou: z.boolean().optional(),
  editedByHand: z.string().max(300).optional(),
  editReason: z.string().max(240).optional(),

  // Manual corrections & HITL controls
  confirmBusiness: z.boolean().optional(),
  rejectBusiness: z.boolean().optional(),
  confirmContact: z.boolean().optional(),
  inPriorityList: z.boolean().optional(),
  humanNotes: z.string().max(2000).nullable().optional(),

  openingOutreach: z.string().max(4000).optional(),
  outreachSubject: z.string().max(300).optional(),
  personToContact: z.string().max(400).optional(),
  primaryName: z.string().max(120).nullable().optional(),
  primaryTitle: z.string().max(120).nullable().optional(),
  primaryEmail: z.string().max(180).nullable().optional(),
  primaryLinkedin: z.string().max(300).nullable().optional(),
  backupContact: z.string().max(400).optional(),
  approxWorkers: z.string().max(300).optional(),
  handsOnWork: z.string().max(600).optional(),
  firstChannel: z.enum(FIRST_CHANNELS).optional(),
  priority: z.enum(PRIORITIES).optional(),
  readinessClass: z
    .enum(["READY NOW", "HIGH POTENTIAL – NEEDS CONVERSATION", "LONG APPROVAL CYCLE", "LOW PRIORITY", "DISQUALIFIED"])
    .optional(),
  pipelineStage: z
    .enum([
      "discovered",
      "qualified",
      "verified",
      "outreach_ready",
      "contacted",
      "replied",
      "interested",
      "meeting",
      "deployment_opportunity",
      "disqualified",
    ])
    .optional(),
  cadenceStatus: z.enum(["ready", "active", "replied", "completed", "paused", "stopped"]).optional(),
});

export const emailDispatchSchema = z.object({
  leadId: z.string().min(1),
  step: z.union([z.literal(0), z.literal(1), z.literal(2)]).optional(),
  customSubject: z.string().max(300).optional(),
  customBody: z.string().max(5000).optional(),
});

export const linkedinDispatchSchema = z.object({
  leadId: z.string().min(1),
  message: z.string().max(4000).optional(),
});

export const simulateReplySchema = z.object({
  leadId: z.string().min(1),
  replyOption: z.string().min(1).max(120),
});

export const settingsUpdateSchema = z
  .object({
    defaultIndustry: z.string().min(1).max(120).optional(),
    defaultCities: z.string().min(1).max(300).optional(),
    defaultTargetCount: z.coerce.number().int().min(1).max(50).optional(),
    minWorkerThreshold: z.coerce.number().int().min(1).max(100).optional(),
    weightTaskRichness: z.coerce.number().int().min(0).max(100).optional(),
    weightSiteScale: z.coerce.number().int().min(0).max(100).optional(),
    weightDecisionSpeed: z.coerce.number().int().min(0).max(100).optional(),
    weightContactVerif: z.coerce.number().int().min(0).max(100).optional(),
    confidenceHighMin: z.coerce.number().int().min(50).max(95).optional(),
    confidenceMediumMin: z.coerce.number().int().min(20).max(74).optional(),
    assumedHoursPerDay: z.coerce.number().min(1).max(12).optional(),
    assumedDeploymentDays: z.coerce.number().min(0.5).max(7).optional(),
    eligibleWorkerRatio: z.coerce.number().min(0.1).max(1).optional(),
    illustrativePayoutPerHourINR: z.coerce.number().int().min(50).max(5000).optional(),
    followUpDay1: z.coerce.number().int().min(1).max(14).optional(),
    followUpDay2: z.coerce.number().int().min(2).max(30).optional(),
    dailyEmailCap: z.coerce.number().int().min(1).max(500).optional(),
    dailyDmCap: z.coerce.number().int().min(1).max(200).optional(),
    safeDemoModeUi: z.boolean().optional(),
  })
  .refine(
    (data) => {
      if (
        data.weightTaskRichness !== undefined &&
        data.weightSiteScale !== undefined &&
        data.weightDecisionSpeed !== undefined &&
        data.weightContactVerif !== undefined
      ) {
        return data.weightTaskRichness + data.weightSiteScale + data.weightDecisionSpeed + data.weightContactVerif === 100;
      }
      return true;
    },
    { message: "Business Fit scoring weights must sum to exactly 100." },
  );

export const geminiScoringResponseSchema = z.object({
  businessType: z.string().min(2).max(140),
  cityAndSites: z.string().min(2).max(180),
  approxWorkers: z.string().min(2).max(260),
  handsOnWork: z.string().min(4).max(400),
  whyThisCompany: z.string().min(4).max(500),
  firstChannel: z.enum(FIRST_CHANNELS),
  taskRichnessPoints: z.number().int().min(0).max(100),
  taskRichnessReason: z.string().min(2).max(400),
  siteScalePoints: z.number().int().min(0).max(100),
  siteScaleReason: z.string().min(2).max(400),
  decisionSpeedPoints: z.number().int().min(0).max(100),
  decisionSpeedReason: z.string().min(2).max(400),
  contactVerifPoints: z.number().int().min(0).max(100),
  contactVerifReason: z.string().min(2).max(400),
});
