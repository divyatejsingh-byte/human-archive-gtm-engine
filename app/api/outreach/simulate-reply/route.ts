import { NextResponse } from "next/server";
import { db, parseJSON } from "@/lib/db";
import { classifyAndDraftSimulatedReply } from "@/lib/ha-scripts";
import { serializeLead } from "@/lib/ha-serialize";
import type { DispatchLog } from "@/lib/ha-types";
import { simulateReplySchema } from "@/lib/ha-validation";

export const dynamic = "force-dynamic";

/**
 * POST /api/outreach/simulate-reply
 * Classifies simulated prospect reply across all 7 outcomes, cancels Day 3/6 follow-ups
 * for every outcome except "No response", updates pipelineStage, and drafts a tailored 3-line response.
 */
export async function POST(req: Request) {
  try {
    const raw = await req.json().catch(() => ({}));
    const parsed = simulateReplySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "leadId and replyOption are required" }, { status: 400 });
    }
    const { leadId, replyOption } = parsed.data;

    const existing = await db.lead.findUnique({ where: { id: leadId } });
    if (!existing) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    }

    const result = classifyAndDraftSimulatedReply(
      {
        companyName: existing.companyName,
        city: existing.city,
        primaryName: existing.primaryName,
        handsOnWork: existing.handsOnWork,
        estimatedRecordingHours: existing.estimatedRecordingHours,
        estimatedSitePayoutINR: existing.estimatedSitePayoutINR,
      },
      replyOption,
    );

    const now = new Date();
    const logs = parseJSON<DispatchLog[]>(existing.outreachLogs, []);
    logs.unshift({
      at: now.toISOString(),
      channel: "system",
      mode: result.shouldStopCadence ? "simulated_reply_auto_stop" : "simulated_no_response",
      target: existing.companyName,
      note: result.shouldStopCadence
        ? `Simulated reply "${result.replyOption}" -> Intent: ${result.intentLabel}. Cadence ${result.cadenceStatusLabel}; Day 3/6 follow-ups cancelled.`
        : `Simulated "${result.replyOption}" -> Cadence remains active for Day 3 / Day 6 follow-ups.`,
      status: "logged",
    });

    const updated = await db.lead.update({
      where: { id: leadId },
      data: {
        cadenceStatus: result.shouldStopCadence ? "replied" : existing.cadenceStatus === "ready" ? "active" : existing.cadenceStatus,
        repliedAt: result.shouldStopCadence ? now : existing.repliedAt,
        nextFollowUpAt: result.shouldStopCadence
          ? null
          : existing.nextFollowUpAt ?? new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000),
        replyIntent: result.intent,
        replyOption: result.replyOption,
        replyDraftSuggested: result.suggestedReply,
        pipelineStage: result.nextPipelineStage,
        outreachLogs: JSON.stringify(logs.slice(0, 40)),
      },
      include: { auditLogs: { orderBy: { createdAt: "desc" }, take: 30 } },
    });

    return NextResponse.json({
      ok: true,
      result,
      lead: serializeLead(updated),
    });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
