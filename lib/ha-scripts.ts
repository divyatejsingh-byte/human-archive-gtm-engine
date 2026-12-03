/**
 * Pure, client-safe Multi-Channel Outreach Kit (8 assets) + 7-Outcome Reply Classifier.
 */

import type { EconomicsAssumptions, OutreachKit, SimulatedReplyResult } from "./ha-types";

export const SIMULATED_REPLY_OPTIONS = [
  "Interested",
  "Wants more information",
  "Requests WhatsApp details",
  "Requests a callback",
  "Not interested",
  "Out of office",
  "No response",
] as const;

export type SimulatedReplyOption = (typeof SIMULATED_REPLY_OPTIONS)[number];

export interface OutreachScriptInput {
  companyName: string;
  city: string;
  businessType: string;
  handsOnWork: string;
  primaryName: string | null;
  primaryTitle?: string | null;
  businessStructure?: string;
  estimatedRecordingHours?: number;
  estimatedSitePayoutINR?: number;
}

function firstNameOf(fullName: string | null | undefined): string {
  if (!fullName) return "there";
  const first = fullName.trim().split(/\s+/)[0];
  return first && first.length >= 2 ? first : "there";
}

function primaryTaskPhrase(input: Pick<OutreachScriptInput, "handsOnWork" | "businessType">): string {
  const first = input.handsOnWork.split(",")[0]?.trim();
  return (first || input.businessType || "hands-on technical work").toLowerCase();
}

export function buildWhatsappAndPhoneScripts(input: OutreachScriptInput): {
  whatsappMessage: string;
  phoneScript: [string, string, string];
} {
  const greeting = input.primaryName ? `Hi ${firstNameOf(input.primaryName)},` : `Hi ${input.companyName} team,`;
  const task = primaryTaskPhrase(input);
  const payoutHint =
    input.estimatedSitePayoutINR && input.estimatedSitePayoutINR > 0
      ? ` (illustrative est. ~₹${input.estimatedSitePayoutINR.toLocaleString("en-IN")} depending on eligible hours)`
      : "";

  const whatsappMessage = [
    `${greeting} saw ${input.companyName}'s ${task} work in ${input.city}.`,
    `At Human Archive (YC W26), we compensate workshops for eligible recording hours${payoutHint} while technicians wear lightweight cap cameras during their regular job.`,
    `Could I share our 1-page deployment overview or hop on a 5-min call this week?`,
  ].join("\n");

  const phoneScript: [string, string, string] = [
    `0–10s Hook: "${greeting} calling from Human Archive — we noticed ${input.companyName}'s ${task} setup in ${input.city} and are scheduling 1–2 day workshop shoots there this week."`,
    `10–20s Value: "Your technicians wear a small cap camera doing their normal bench work, and we compensate the business for eligible recorded hours${payoutHint} with zero staging required."`,
    `20–30s Ask: "If I send a quick 1-page summary on WhatsApp right now, could we do a 5-minute call tomorrow to check station fit?"`,
  ];

  return { whatsappMessage, phoneScript };
}

export function buildFullOutreachKit(
  input: OutreachScriptInput,
  assumptions?: Partial<EconomicsAssumptions>,
): OutreachKit {
  const greeting = input.primaryName ? `Hi ${firstNameOf(input.primaryName)},` : `Hi ${input.companyName} team,`;
  const task = primaryTaskPhrase(input);
  const days = assumptions?.assumedDeploymentDays ?? 1.5;
  const signOff = "— Human Archive Partnerships";
  const { whatsappMessage, phoneScript } = buildWhatsappAndPhoneScripts(input);

  const subject = `${input.companyName} (${input.city}) — 1–2 day paid ${task} recording pilot`;

  const openingEmail = [
    greeting,
    `I came across ${input.companyName}'s ${task} operations in ${input.city}.`,
    `At Human Archive (YC W26), we run 1–2 day on-site video deployments where skilled technicians wear lightweight cap cameras while doing their regular work.`,
    `Businesses receive compensation for eligible recording hours, and our field coordinator handles setup without disrupting your daily schedule.`,
    `Would you be open to a quick 5-minute call this week to see if a ${days}-day pilot fits your team?`,
    signOff,
  ].join("\n");

  const linkedinConnectionNote = `${greeting} I noticed ${input.companyName}'s ${task} team in ${input.city}. We compensate hands-on workshops at Human Archive (YC W26) for 1–2 day cap-camera recordings of normal bench work. Would love to connect and share details.`;

  const linkedinDm = [
    greeting,
    `Thanks for connecting — I reached out because ${input.companyName}'s ${task} work in ${input.city} is a strong match for Human Archive (YC W26).`,
    `We deploy on-site for 1–2 days with small cap cameras so technicians keep working normally, and compensate the business for eligible recording hours.`,
    `Happy to send a 1-page overview or jump on a 5-minute call if you're open to exploring a pilot.`,
  ].join("\n");

  const followUpDay3 = [
    greeting,
    `Quick follow-up on my note about ${input.companyName}'s ${task} floor in ${input.city}.`,
    `We're finalizing our ${input.city} field calendar for this week — typical 1–2 day deployments cover eligible technician hours with zero workflow changes.`,
    `Open to a quick 5-minute call tomorrow to review payout criteria and privacy guidelines?`,
    signOff,
  ].join("\n");

  const followUpDay6 = [
    greeting,
    `Final check-in from my side — our ${input.city} coordinator is locking this month's recording slots.`,
    `If hosting a 1–2 day cap-camera recording at ${input.companyName} isn't a priority right now, no problem at all and I won't follow up again.`,
    `If you'd like the 1-page overview for later, just reply "info" and I'll send it over.`,
    signOff,
  ].join("\n");

  const meetingRequest = [
    greeting,
    `Great speaking with you — let's lock a 10-minute scoping call for ${input.companyName} (${input.city}) to review bench layout, privacy boundaries, and eligible hour terms.`,
    `Does tomorrow at 11:30 AM IST or 4:00 PM IST work? Happy to send a calendar invite.`,
  ].join("\n");

  return {
    subject,
    openingEmail,
    linkedinConnectionNote: linkedinConnectionNote.slice(0, 295),
    linkedinDm,
    whatsappMessage,
    phoneScript,
    followUpDay3,
    followUpDay6,
    meetingRequest,
  };
}

/**
 * Response-aware 7-outcome reply classifier & next-response drafter.
 * Auto-stops cadence immediately on any response except "No response".
 */
export function classifyAndDraftSimulatedReply(
  input: Pick<OutreachScriptInput, "companyName" | "city" | "primaryName" | "handsOnWork" | "estimatedRecordingHours" | "estimatedSitePayoutINR">,
  replyOption: string,
): SimulatedReplyResult {
  const name = input.primaryName ? firstNameOf(input.primaryName) : `${input.companyName} team`;
  const task = primaryTaskPhrase({ handsOnWork: input.handsOnWork, businessType: "workshop work" });
  const hrs =
    input.estimatedRecordingHours && input.estimatedRecordingHours > 0
      ? `~${input.estimatedRecordingHours} modelled hrs`
      : "1–2 days";
  const payout =
    input.estimatedSitePayoutINR && input.estimatedSitePayoutINR > 0
      ? `illustrative est. ~₹${input.estimatedSitePayoutINR.toLocaleString("en-IN")}`
      : "eligible hourly payout";
  const now = new Date().toISOString();

  // Map legacy labels cleanly too
  const normalized =
    replyOption === "Interested — let's talk"
      ? "Interested"
      : replyOption === "Send details on WhatsApp"
        ? "Requests WhatsApp details"
        : replyOption;

  switch (normalized) {
    case "Interested":
      return {
        replyOption,
        intent: "positive_interested",
        intentLabel: "Interested · Ready for Scoping Call",
        cadenceStatusLabel: "STOPPED (Reply Received)",
        shouldStopCadence: true,
        nextPipelineStage: "interested",
        at: now,
        suggestedReply: [
          `Great to hear, ${name}! Let's do a quick 10-minute scoping call tomorrow at 11:30 AM or 4:00 PM IST.`,
          `We'll confirm which ${task} benches in ${input.city} fit (${hrs}, ${payout} subject to eligible hours) and review privacy preferences.`,
          `Reply with a time that works and I'll send the calendar invite.`,
        ].join("\n"),
      };

    case "Wants more information":
      return {
        replyOption,
        intent: "positive_more_info",
        intentLabel: "Warm · Information Requested",
        cadenceStatusLabel: "STOPPED (Reply Received)",
        shouldStopCadence: true,
        nextPipelineStage: "interested",
        at: now,
        suggestedReply: [
          `Happy to share details, ${name} — our ${input.city} coordinator brings lightweight cap cameras for 1–2 days while your team runs normal ${task} jobs.`,
          `Only non-sensitive bench work is recorded (no customer/patient info), and compensation is calculated transparently on verified eligible hours (${payout}).`,
          `Would a quick 5-minute call on Thursday work to answer any floor questions?`,
        ].join("\n"),
      };

    case "Requests WhatsApp details":
      return {
        replyOption,
        intent: "positive_whatsapp",
        intentLabel: "Warm · WhatsApp Details Requested",
        cadenceStatusLabel: "STOPPED (Reply Received)",
        shouldStopCadence: true,
        nextPipelineStage: "interested",
        at: now,
        suggestedReply: [
          `Thanks ${name} — sharing the quick summary for ${input.companyName} (${input.city}) on WhatsApp:`,
          `1–2 day lightweight cap-camera shoot covering normal ${task} work (${hrs}, ${payout} subject to eligible hours & station review).`,
          `Let me know a good 5-min window for our ${input.city} field lead to confirm bench details.`,
        ].join("\n"),
      };

    case "Requests a callback":
      return {
        replyOption,
        intent: "positive_callback",
        intentLabel: "Warm · Callback Requested",
        cadenceStatusLabel: "STOPPED (Reply Received)",
        shouldStopCadence: true,
        nextPipelineStage: "interested",
        at: now,
        suggestedReply: [
          `Sure thing, ${name} — I've scheduled a quick callback for ${input.companyName} (${input.city}) today between 3:00–5:00 PM IST.`,
          `We'll keep it under 5 minutes to cover ${task} station eligibility, privacy guardrails, and payout terms.`,
          `Let me know if another window suits your workshop floor better.`,
        ].join("\n"),
      };

    case "Not interested":
      return {
        replyOption,
        intent: "declined",
        intentLabel: "Declined · Do-Not-Contact Logged",
        cadenceStatusLabel: "STOPPED (Reply Received)",
        shouldStopCadence: true,
        nextPipelineStage: "disqualified",
        at: now,
        suggestedReply: [
          `Understood, ${name} — appreciate the direct response.`,
          `I've cancelled all automated follow-ups for ${input.companyName} immediately so you won't hear from us again.`,
          `Wishing your ${input.city} team a productive week ahead.`,
        ].join("\n"),
      };

    case "Out of office":
      return {
        replyOption,
        intent: "ooo",
        intentLabel: "Out of Office · Sequence Halted",
        cadenceStatusLabel: "STOPPED (Reply Received)",
        shouldStopCadence: true,
        nextPipelineStage: "replied",
        at: now,
        suggestedReply: [
          `Thanks for the auto-reply, ${name} — hope you have a smooth time away.`,
          `I've paused automated follow-ups for ${input.companyName} (${input.city}) so nothing queues while you're out.`,
          `Feel free to reply whenever you're back and want to revisit a 1–2 day pilot.`,
        ].join("\n"),
      };

    default:
      // "No response" — keep Day 3 / Day 6 cadence active
      return {
        replyOption: replyOption || "No response",
        intent: "no_response",
        intentLabel: "No Response Yet · Cadence Remains Active",
        cadenceStatusLabel: "Active (Day 3 / Day 6 Queued)",
        shouldStopCadence: false,
        nextPipelineStage: "contacted",
        at: now,
        suggestedReply: [
          `No reply recorded yet from ${name} at ${input.companyName}.`,
          `Automated Day 3 payout-bump and Day 6 final check-in remain scheduled in the Follow-up Manager.`,
          `You can trigger the next bump manually or wait for the scheduled cadence window.`,
        ].join("\n"),
      };
  }
}
