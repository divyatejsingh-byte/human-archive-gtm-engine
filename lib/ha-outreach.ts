import { Resend } from "resend";
import { getDemoLinkedinUrl, getDemoRecipientEmail, isSafeDemoMode } from "@/config/human-archive";
import { logCredit, todayKey } from "./credits";
import { db, parseJSON } from "./db";
import { geminiJSON, hasGemini } from "./gemini";
import {
  buildFullOutreachKit,
  buildWhatsappAndPhoneScripts,
  classifyAndDraftSimulatedReply,
  SIMULATED_REPLY_OPTIONS,
} from "./ha-scripts";
import { logApiRequest } from "./ha-telemetry";
import { getAppSettings } from "./ha-settings";
import type { DispatchLog } from "./ha-types";

export {
  buildFullOutreachKit,
  buildWhatsappAndPhoneScripts,
  classifyAndDraftSimulatedReply,
  SIMULATED_REPLY_OPTIONS,
};

export interface DraftInput {
  companyName: string;
  city: string;
  businessType: string;
  handsOnWork: string;
  primaryName: string | null;
  primaryTitle: string | null;
  businessStructure?: string;
  estimatedRecordingHours?: number;
  estimatedSitePayoutINR?: number;
}

const DRAFT_SCHEMA = {
  type: "object",
  properties: {
    subject: { type: "string" },
    body: { type: "string" },
  },
  required: ["subject", "body"],
};

function firstNameOf(fullName: string | null | undefined): string {
  if (!fullName) return "there";
  const first = fullName.trim().split(/\s+/)[0];
  return first && first.length >= 2 ? first : "there";
}

function fallbackPlainOutreach(input: DraftInput): { subject: string; body: string } {
  const kit = buildFullOutreachKit(input);
  return { subject: kit.subject, body: kit.openingEmail };
}

/**
 * Generates plain-language ~5-line outreach copy with zero AI buzzwords and zero unsupported promises.
 */
export async function draftPlainLanguageOutreach(input: DraftInput): Promise<{ subject: string; body: string }> {
  if (!hasGemini()) {
    return fallbackPlainOutreach(input);
  }

  const sender = (process.env.SENDER_NAME || "").trim();
  const signOff =
    sender && !/^human archive/i.test(sender)
      ? `— ${sender}, Human Archive`
      : "— Human Archive Partnerships";
  const system = `You write short, plain-language Business Development outreach for Human Archive (YC W26).
STRICT RULES:
- Exactly 5 short lines in the body (plus a 1-line sign-off: "${signOff}").
- Plain, direct, everyday English. ZERO buzzwords ("synergy", "revolutionary", "cutting-edge", "leverage", "embodied AI", "foundation models", "game-changing", "thrilled", "hope this finds you well").
- Do NOT invent or include any personal sender first name unless provided in the sign-off.
- Must include ALL three points:
  1. Mention their specific hands-on work in their city (never make up facts).
  2. Explain clearly that Human Archive compensates businesses for eligible recording hours while workers wear a small cap camera doing their normal job with minimal/zero workflow disruption.
  3. End with a quick 5-minute call CTA.
- Do NOT make unsupported guarantees about exact compensation amounts or blanket privacy clearances.
- Subject line: short, direct, under 65 chars, no exclamation marks or clickbait.`;

  const prompt = `Write an opening email/DM for:
Company: ${input.companyName}
City: ${input.city}
Type of business: ${input.businessType}
Specific hands-on work: ${input.handsOnWork}
Contact first name: ${input.primaryName ? firstNameOf(input.primaryName) : "none (address the workshop/lab team)"}`;

  try {
    const res = await geminiJSON<{ subject: string; body: string }>({
      system,
      prompt,
      schema: DRAFT_SCHEMA,
      temperature: 0.3,
    });
    if (!res.body?.trim()) return fallbackPlainOutreach(input);
    return {
      subject: res.subject?.trim() || fallbackPlainOutreach(input).subject,
      body: res.body.trim(),
    };
  } catch {
    return fallbackPlainOutreach(input);
  }
}

export function buildFollowUpEmail(
  lead: {
    companyName: string;
    city: string;
    businessType: string;
    handsOnWork: string;
    primaryName: string | null;
    outreachSubject: string | null;
  },
  followUpNumber: 1 | 2,
): { subject: string; body: string } {
  const kit = buildFullOutreachKit({
    companyName: lead.companyName,
    city: lead.city,
    businessType: lead.businessType,
    handsOnWork: lead.handsOnWork,
    primaryName: lead.primaryName,
  });
  const baseSubject = lead.outreachSubject || kit.subject;
  return {
    subject: `Re: ${baseSubject}`,
    body: followUpNumber === 1 ? kit.followUpDay3 : kit.followUpDay6,
  };
}

export async function getDailyOutreachCounts(): Promise<{
  emailsToday: number;
  emailCap: number;
  dmsToday: number;
  dmCap: number;
}> {
  const date = todayKey();
  const [emailsToday, dmsToday, settings] = await Promise.all([
    db.creditLog.count({ where: { date, provider: "resend" } }),
    db.creditLog.count({ where: { date, provider: "linkedin" } }),
    getAppSettings(),
  ]);
  return {
    emailsToday,
    emailCap: Number(process.env.DAILY_EMAIL_CAP || settings.dailyEmailCap || 25),
    dmsToday,
    dmCap: Number(process.env.DAILY_DM_CAP || settings.dailyDmCap || 15),
  };
}

function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
}

/**
 * Dispatches Initial Email (step 0 -> Day 0), Follow-Up #1 (step 1), or Follow-Up #2 (step 2) via Resend.
 * Enforces:
 * - SAFE_DEMO_MODE (default true): overrides `to` with DEMO_RECIPIENT_EMAIL and prefixes subject with `[DEMO — Intended for: {Name} <{Email}>]`
 * - Duplicate-send prevention (blocks re-sending a step that was already sent)
 * - Auto-stop on reply, opt-out, disqualification, or after Day 6
 * - Daily send caps from AppSettings / env
 */
export async function dispatchEmailForLead(
  leadId: string,
  opts: { step?: 0 | 1 | 2; customSubject?: string; customBody?: string } = {},
) {
  const lead = await db.lead.findUnique({ where: { id: leadId }, include: { auditLogs: { orderBy: { createdAt: "desc" }, take: 20 } } });
  if (!lead) throw new Error("Lead not found");
  if (lead.humanDisqualified || lead.readinessClass === "DISQUALIFIED" || lead.pipelineStage === "disqualified") {
    throw new Error("Blocked: lead is disqualified — outreach is stopped.");
  }
  if (lead.cadenceStatus === "replied" || lead.repliedAt) {
    throw new Error("Auto-stop active: this lead already replied. Cadence is halted.");
  }
  if (lead.cadenceStatus === "stopped") {
    throw new Error("Cadence is manually stopped for this lead.");
  }

  const [counts, settings] = await Promise.all([getDailyOutreachCounts(), getAppSettings()]);
  if (counts.emailCap > 0 && counts.emailsToday >= counts.emailCap) {
    throw new Error(`Daily email send cap reached (${counts.emailsToday}/${counts.emailCap}).`);
  }

  const step = opts.step ?? (lead.cadenceStep === 0 ? 0 : lead.cadenceStep === 1 ? 1 : 2);

  // Duplicate-send prevention
  if (step === 0 && lead.emailSentAt) {
    throw new Error("Duplicate-send guard: Initial Day 0 email was already dispatched for this lead.");
  }
  if (step === 1 && lead.followUp1SentAt) {
    throw new Error("Duplicate-send guard: Follow-up #1 was already dispatched for this lead.");
  }
  if (step === 2 && lead.followUp2SentAt) {
    throw new Error("Auto-stop active: Final Follow-up #2 was already sent.");
  }

  let rawSubject = opts.customSubject?.trim() || lead.outreachSubject || `Paid 1–2 day video recording at ${lead.companyName} (${lead.city})`;
  let body = opts.customBody?.trim() || lead.openingOutreach;

  if (step === 1) {
    const f1 = buildFollowUpEmail(lead, 1);
    rawSubject = opts.customSubject?.trim() || f1.subject;
    body = opts.customBody?.trim() || f1.body;
  } else if (step === 2) {
    const f2 = buildFollowUpEmail(lead, 2);
    rawSubject = opts.customSubject?.trim() || f2.subject;
    body = opts.customBody?.trim() || f2.body;
  }

  const safeDemo = isSafeDemoMode() || settings.safeDemoModeUi;
  const intendedName = lead.primaryName || lead.companyName;
  const intendedEmail = lead.primaryEmail || "no-verified-email@workshop.local";

  if (!safeDemo && !lead.primaryEmail) {
    throw new Error("Live send blocked: no verified recipient email on this lead. Keep Safe Demo Mode enabled or verify an email first.");
  }

  const actualTo = safeDemo ? getDemoRecipientEmail() : lead.primaryEmail!;
  const actualSubject = safeDemo ? `[DEMO — Intended for: ${intendedName} <${intendedEmail}>] ${rawSubject}` : rawSubject;

  const resendKey = process.env.RESEND_API_KEY;
  const fromAddr = process.env.RESEND_FROM || "Human Archive BD <onboarding@resend.dev>";

  let sendMode: "resend_safe_demo" | "resend_live" | "dry_run" = "dry_run";
  let resendId: string | null = null;

  const t0 = Date.now();
  if (resendKey) {
    const resend = new Resend(resendKey);
    const { data, error } = await resend.emails.send({
      from: fromAddr,
      to: [actualTo],
      subject: actualSubject,
      text: body,
    });
    if (error) {
      await logApiRequest({
        runId: lead.runId,
        provider: "resend",
        operation: step === 0 ? "send-email" : `followup-${step}`,
        status: "failed",
        durationMs: Date.now() - t0,
        creditsUsed: 0,
        errorMessage: error.message,
      });
      const errLogs = parseJSON<DispatchLog[]>(lead.outreachLogs, []);
      errLogs.unshift({
        at: new Date().toISOString(),
        channel: step === 0 ? "email" : step === 1 ? "followup_1" : "followup_2",
        mode: "resend_error",
        target: actualTo,
        intendedFor: `${intendedName} <${intendedEmail}>`,
        subject: actualSubject,
        note: `Resend API error: ${error.message}`,
        status: "error",
      });
      await db.lead.update({ where: { id: lead.id }, data: { outreachLogs: JSON.stringify(errLogs.slice(0, 40)) } });
      throw new Error(`Resend error: ${error.message}`);
    }
    resendId = data?.id ?? null;
    sendMode = safeDemo ? "resend_safe_demo" : "resend_live";
    await logApiRequest({
      runId: lead.runId,
      provider: "resend",
      operation: step === 0 ? "send-email" : `followup-${step}`,
      status: "success",
      durationMs: Date.now() - t0,
      creditsUsed: 1,
    });
  } else {
    await logApiRequest({
      runId: lead.runId,
      provider: "resend",
      operation: step === 0 ? "send-email-dryrun" : `followup-${step}-dryrun`,
      status: "skipped",
      durationMs: Date.now() - t0,
      creditsUsed: 0,
    });
  }

  const now = new Date();
  const channelKey: DispatchLog["channel"] = step === 0 ? "email" : step === 1 ? "followup_1" : "followup_2";
  const logs = parseJSON<DispatchLog[]>(lead.outreachLogs, []);
  logs.unshift({
    at: now.toISOString(),
    channel: channelKey,
    mode: sendMode,
    target: actualTo,
    intendedFor: `${intendedName} <${intendedEmail}>`,
    subject: actualSubject,
    note:
      sendMode === "dry_run"
        ? `Dry-run logged (RESEND_API_KEY not set). Safe target: ${actualTo}.`
        : safeDemo
          ? `Safe Demo Mode sent via Resend to ${actualTo} (intended for ${intendedName}).`
          : `Sent live via Resend to ${actualTo}.`,
    status: "sent",
  });

  const nextStep = Math.max(lead.cadenceStep, step + 1);
  const nextStatus = nextStep >= 3 ? "completed" : "active";
  const nextFollowUpAt =
    nextStep === 1
      ? addDays(now, settings.followUpDay1)
      : nextStep === 2
        ? addDays(now, Math.max(1, settings.followUpDay2 - settings.followUpDay1))
        : null;

  const updated = await db.lead.update({
    where: { id: lead.id },
    data: {
      cadenceStep: nextStep,
      cadenceStatus: nextStatus,
      nextFollowUpAt,
      pipelineStage: lead.pipelineStage === "replied" || lead.pipelineStage === "interested" || lead.pipelineStage === "meeting" || lead.pipelineStage === "deployment_opportunity"
        ? lead.pipelineStage
        : "contacted",
      ...(step === 0
        ? {
            emailSentAt: now,
            emailSendMode: sendMode,
            emailResendId: resendId,
            emailRecipientActual: actualTo,
          }
        : {}),
      ...(step === 1 ? { followUp1SentAt: now } : {}),
      ...(step === 2 ? { followUp2SentAt: now } : {}),
      outreachLogs: JSON.stringify(logs.slice(0, 40)),
    },
    include: { auditLogs: { orderBy: { createdAt: "desc" }, take: 20 } },
  });

  await logCredit(channelKey, lead.companyName.slice(0, 60), sendMode === "dry_run", "resend", 1).catch(() => {});

  return {
    lead: updated,
    mode: sendMode,
    safeDemo,
    actualTo,
    intendedFor: `${intendedName} <${intendedEmail}>`,
    actualSubject,
    resendId,
    stepSent: step,
  };
}
