import { NextResponse } from "next/server";
import { db, parseJSON } from "@/lib/db";
import { computeDeploymentEconomics } from "@/lib/ha-economics";
import { derivePipelineStage } from "@/lib/ha-intelligence";
import { captureLearnedRulesFromPatch } from "@/lib/ha-learning";
import { serializeLead } from "@/lib/ha-serialize";
import { getAppSettings } from "@/lib/ha-settings";
import type { ContactVerifyStatus, DispatchLog, ReadinessClass } from "@/lib/ha-types";
import { leadPatchSchema } from "@/lib/ha-validation";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const existing = await db.lead.findUnique({ where: { id }, include: { auditLogs: true } });
  if (!existing) return NextResponse.json({ error: "Lead not found" }, { status: 404 });

  const raw = await req.json().catch(() => ({}));
  const parsed = leadPatchSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid update payload" }, { status: 400 });
  }
  const body = parsed.data;
  const reason = body.editReason?.trim() || "Manual HITL verification / edit";

  // Preserve immutable original AI snapshot before any human edit
  const originalSnapshotJson =
    existing.originalSnapshotJson ??
    JSON.stringify({
      companyName: existing.companyName,
      approxWorkers: existing.approxWorkers,
      handsOnWork: existing.handsOnWork,
      personToContact: existing.personToContact,
      totalScore: existing.totalScore,
      confidenceScore: existing.confidenceScore,
      readinessClass: existing.readinessClass,
      openingOutreach: existing.openingOutreach,
    });

  const auditEntries: { field: string; previousValue: string; updatedValue: string; reason: string }[] = [];
  const data: Record<string, unknown> = { originalSnapshotJson };
  const editedFields: string[] = [];

  const track = (field: string, prev: string, next: string) => {
    if (prev !== next) {
      auditEntries.push({ field, previousValue: prev, updatedValue: next, reason });
      editedFields.push(field);
    }
  };

  if (typeof body.checkedByYou === "boolean" && body.checkedByYou !== existing.checkedByYou) {
    data.checkedByYou = body.checkedByYou;
    track("checkedByYou", existing.checkedByYou ? "Yes" : "No", body.checkedByYou ? "Yes" : "No");
  }

  if (typeof body.confirmBusiness === "boolean") {
    data.humanConfirmedBusiness = body.confirmBusiness;
    if (body.confirmBusiness) {
      data.humanDisqualified = false;
      data.checkedByYou = true;
    }
    track("humanConfirmedBusiness", String(existing.humanConfirmedBusiness), String(body.confirmBusiness));
  }

  if (typeof body.rejectBusiness === "boolean") {
    data.humanDisqualified = body.rejectBusiness;
    if (body.rejectBusiness) {
      data.readinessClass = "DISQUALIFIED";
      data.pipelineStage = "disqualified";
      data.cadenceStatus = "stopped";
      data.nextFollowUpAt = null;
      data.checkedByYou = true;
    }
    track("humanDisqualified", String(existing.humanDisqualified), String(body.rejectBusiness));
  }

  if (typeof body.confirmContact === "boolean") {
    data.humanConfirmedContact = body.confirmContact;
    if (body.confirmContact) {
      data.primaryVerifyStatus = "Verified";
      data.checkedByYou = true;
    }
    track("humanConfirmedContact", String(existing.humanConfirmedContact), String(body.confirmContact));
  }

  if (typeof body.inPriorityList === "boolean" && body.inPriorityList !== existing.inPriorityList) {
    data.inPriorityList = body.inPriorityList;
    track("inPriorityList", existing.inPriorityList ? "Yes" : "No", body.inPriorityList ? "Yes" : "No");
  }

  if (body.humanNotes !== undefined && body.humanNotes !== existing.humanNotes) {
    data.humanNotes = body.humanNotes;
    track("humanNotes", existing.humanNotes ?? "", body.humanNotes ?? "");
  }

  if (typeof body.openingOutreach === "string" && body.openingOutreach !== existing.openingOutreach) {
    data.openingOutreach = body.openingOutreach;
    track("openingOutreach", existing.openingOutreach, body.openingOutreach);
  }
  if (typeof body.outreachSubject === "string" && body.outreachSubject !== existing.outreachSubject) {
    data.outreachSubject = body.outreachSubject;
    track("outreachSubject", existing.outreachSubject ?? "", body.outreachSubject);
  }

  if (typeof body.approxWorkers === "string" && body.approxWorkers !== existing.approxWorkers) {
    data.approxWorkers = body.approxWorkers;
    const settings = await getAppSettings();
    const econ = computeDeploymentEconomics(body.approxWorkers, settings);
    data.estimatedRecordingHours = econ.estimatedRecordingHours;
    data.estimatedSitePayoutINR = econ.illustrativeSitePayoutINR;
    track("approxWorkers", existing.approxWorkers, body.approxWorkers);
  }

  if (typeof body.handsOnWork === "string" && body.handsOnWork !== existing.handsOnWork) {
    data.handsOnWork = body.handsOnWork;
    track("handsOnWork", existing.handsOnWork, body.handsOnWork);
  }

  if (typeof body.personToContact === "string" && body.personToContact !== existing.personToContact) {
    data.personToContact = body.personToContact;
    track("personToContact", existing.personToContact, body.personToContact);
  }
  if (body.primaryName !== undefined && body.primaryName !== existing.primaryName) {
    data.primaryName = body.primaryName;
    track("primaryName", existing.primaryName ?? "", body.primaryName ?? "");
  }
  if (body.primaryTitle !== undefined && body.primaryTitle !== existing.primaryTitle) {
    data.primaryTitle = body.primaryTitle;
    track("primaryTitle", existing.primaryTitle ?? "", body.primaryTitle ?? "");
  }
  if (body.primaryEmail !== undefined && body.primaryEmail !== existing.primaryEmail) {
    data.primaryEmail = body.primaryEmail;
    track("primaryEmail", existing.primaryEmail ?? "", body.primaryEmail ?? "");
  }
  if (body.primaryLinkedin !== undefined && body.primaryLinkedin !== existing.primaryLinkedin) {
    data.primaryLinkedin = body.primaryLinkedin;
    track("primaryLinkedin", existing.primaryLinkedin ?? "", body.primaryLinkedin ?? "");
  }
  if (typeof body.backupContact === "string" && body.backupContact !== existing.backupContact) {
    data.backupContact = body.backupContact;
    track("backupContact", existing.backupContact, body.backupContact);
  }
  if (typeof body.firstChannel === "string" && body.firstChannel !== existing.firstChannel) {
    data.firstChannel = body.firstChannel;
    track("firstChannel", existing.firstChannel, body.firstChannel);
  }
  if (typeof body.priority === "string" && body.priority !== existing.priority) {
    data.priority = body.priority;
    track("priority", existing.priority, body.priority);
  }
  if (typeof body.readinessClass === "string" && body.readinessClass !== existing.readinessClass) {
    data.readinessClass = body.readinessClass;
    track("readinessClass", existing.readinessClass, body.readinessClass);
  }
  if (typeof body.pipelineStage === "string" && body.pipelineStage !== existing.pipelineStage) {
    data.pipelineStage = body.pipelineStage;
    track("pipelineStage", existing.pipelineStage, body.pipelineStage);
  }

  if (typeof body.editedByHand === "string") {
    data.editedByHand = body.editedByHand.trim() || "No";
  } else if (editedFields.length > 0) {
    const prev = existing.editedByHand && existing.editedByHand !== "No" ? `${existing.editedByHand}; ` : "";
    data.editedByHand = `${prev}Yes (edited ${editedFields.join(", ")})`.slice(0, 280);
  }

  if (body.cadenceStatus && body.cadenceStatus !== existing.cadenceStatus) {
    data.cadenceStatus = body.cadenceStatus;
    track("cadenceStatus", existing.cadenceStatus, body.cadenceStatus);
    if (body.cadenceStatus === "replied") {
      const now = new Date();
      data.repliedAt = now;
      data.nextFollowUpAt = null;
      const logs = parseJSON<DispatchLog[]>(existing.outreachLogs, []);
      logs.unshift({
        at: now.toISOString(),
        channel: "system",
        mode: "auto_stop",
        target: existing.companyName,
        note: "Reply recorded — Follow-Up Cadence automatically halted.",
        status: "logged",
      });
      data.outreachLogs = JSON.stringify(logs.slice(0, 40));
    } else if (body.cadenceStatus === "stopped" || body.cadenceStatus === "paused") {
      data.nextFollowUpAt = null;
    }
  }

  // Re-derive pipeline stage if not explicitly overridden and not disqualified
  if (!body.pipelineStage && !body.rejectBusiness) {
    const nextStage = derivePipelineStage({
      humanDisqualified: (data.humanDisqualified as boolean | undefined) ?? existing.humanDisqualified,
      readinessClass: ((data.readinessClass as ReadinessClass | undefined) ?? existing.readinessClass) as ReadinessClass,
      totalScore: existing.totalScore,
      humanConfirmedBusiness: (data.humanConfirmedBusiness as boolean | undefined) ?? existing.humanConfirmedBusiness,
      humanConfirmedContact: (data.humanConfirmedContact as boolean | undefined) ?? existing.humanConfirmedContact,
      primaryVerifyStatus: ((data.primaryVerifyStatus as ContactVerifyStatus | undefined) ?? existing.primaryVerifyStatus) as ContactVerifyStatus,
      emailSentAt: existing.emailSentAt ? existing.emailSentAt.toISOString() : null,
      linkedinDmSentAt: existing.linkedinDmSentAt ? existing.linkedinDmSentAt.toISOString() : null,
      repliedAt: existing.repliedAt ? existing.repliedAt.toISOString() : null,
      replyIntent: existing.replyIntent,
      pipelineStage: existing.pipelineStage as never,
    });
    data.pipelineStage = nextStage;
  }

  const updated = await db.$transaction(async (tx) => {
    if (auditEntries.length > 0) {
      await tx.leadAuditLog.createMany({
        data: auditEntries.map((a) => ({ leadId: id, ...a })),
      });
    }
    return tx.lead.update({
      where: { id },
      data,
      include: { auditLogs: { orderBy: { createdAt: "desc" }, take: 30 } },
    });
  });

  const capturedRules = await captureLearnedRulesFromPatch(existing, body).catch(() => []);

  return NextResponse.json({ ok: true, lead: serializeLead(updated), capturedRules });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  await db.lead.delete({ where: { id } }).catch(() => {});
  return NextResponse.json({ ok: true });
}
