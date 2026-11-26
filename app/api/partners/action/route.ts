import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { addPartnerByDomain } from "@/lib/partner-discovery";
import { draftPartnerEmail } from "@/lib/partner-draft";
import { QUALIFY_SCORE } from "@/lib/partner-logic";
import { isQuarantined } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Human-in-the-loop actions. Body: { id, action, subject?, body?, feedback? } or { action: "add", domain }.
 *   save_draft | redraft | approve | unapprove | reject | restore | mark_contacted | mark_active   (emails and phones come from /api/partners/[id]/enrich)
 * Approval is the only way a partner reaches "approved_to_send"; editing or re-drafting an approved draft withdraws the approval.
 */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { id?: string; action?: string; subject?: string; body?: string; feedback?: string; domain?: string };
  try {
    if (b.action === "add") {
      if (!b.domain) return NextResponse.json({ error: "domain required" }, { status: 400 });
      const r = await addPartnerByDomain(b.domain);
      return NextResponse.json(r, { status: r.added ? 200 : 409 });
    }
    if (!b.id || !b.action) return NextResponse.json({ error: "id and action required" }, { status: 400 });
    const p = await db.channelPartner.findUnique({ where: { id: b.id } });
    if (!p) return NextResponse.json({ error: "Partner not found" }, { status: 404 });

    switch (b.action) {
      case "save_draft": {
        if (!b.subject?.trim() || !b.body?.trim()) return NextResponse.json({ error: "subject and body required" }, { status: 400 });
        await db.channelPartner.update({ where: { id: p.id }, data: { draftSubject: b.subject.trim(), draftBody: b.body.trim(), ...(p.status === "approved_to_send" ? { status: "qualified", approvedAt: null } : {}) } });
        break;
      }
      case "redraft":
        await draftPartnerEmail(p.id, b.feedback);
        break;
      case "approve": {
        if (p.sentAt) return NextResponse.json({ error: "Already sent" }, { status: 409 });
        if (p.status !== "qualified") return NextResponse.json({ error: "Only a qualified partner can be approved" }, { status: 409 });
        if (!p.draftSubject || !p.draftBody) return NextResponse.json({ error: "There is no draft to approve" }, { status: 400 });
        await db.channelPartner.update({ where: { id: p.id }, data: { status: "approved_to_send", approvedAt: new Date() } });
        break;
      }
      case "unapprove":
        if (p.status === "approved_to_send") await db.channelPartner.update({ where: { id: p.id }, data: { status: "qualified", approvedAt: null } });
        break;
      case "reject":
        await db.channelPartner.update({ where: { id: p.id }, data: { status: "rejected", approvedAt: null } });
        break;
      case "restore":
        await db.channelPartner.update({ where: { id: p.id }, data: { status: (p.partnerFitScore ?? 0) >= QUALIFY_SCORE ? "qualified" : "discovered" } });
        break;
      case "mark_contacted":
        // For outreach done outside the app (a call or a message): records it without sending anything.
        await db.channelPartner.update({ where: { id: p.id }, data: { status: "contacted", sentAt: p.sentAt ?? new Date(), sendMode: p.sendMode ?? "manual" } });
        break;
      case "mark_active":
        await db.channelPartner.update({ where: { id: p.id }, data: { status: "partner_active" } });
        break;
      default:
        return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    }
    const fresh = await db.channelPartner.findUniqueOrThrow({ where: { id: p.id } });
    return NextResponse.json({ ok: true, status: fresh.status, sendable: !!fresh.pocEmail && !isQuarantined(fresh.emailStatus) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
