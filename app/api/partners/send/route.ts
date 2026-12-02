import { NextResponse } from "next/server";
import { Resend } from "resend";
import { db } from "@/lib/db";
import { strictMode } from "@/lib/strict";
import { isQuarantined } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * Body: { id }. HARD GUARDS (all read from the database, never the request): the partner must be human-approved (approved_to_send),
 * have a draft, and a recipient whose Hunter status is valid or accept_all. Real-data mode also needs a live Resend key.
 */
export async function POST(req: Request) {
  const { id } = (await req.json().catch(() => ({}))) as { id?: string };
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  const p = await db.channelPartner.findUnique({ where: { id } });
  if (!p) return NextResponse.json({ error: "Partner not found" }, { status: 404 });
  if (p.sentAt) return NextResponse.json({ error: "Already sent" }, { status: 409 });
  if (p.status !== "approved_to_send" || !p.approvedAt) return NextResponse.json({ error: "Blocked: this email has not been approved by a person" }, { status: 403 });
  if (!p.draftSubject || !p.draftBody) return NextResponse.json({ error: "No draft" }, { status: 400 });
  if (!p.pocEmail) return NextResponse.json({ error: "Blocked: no recipient contact" }, { status: 400 });
  if (isQuarantined(p.emailStatus))
    return NextResponse.json({ error: `Blocked: recipient is quarantined (Hunter verification: ${p.emailStatus ?? "none"}). Only valid or accept_all can be sent.` }, { status: 403 });

  const key = process.env.RESEND_API_KEY;
  if (!key && strictMode()) return NextResponse.json({ error: "Real-data mode: sending needs RESEND_API_KEY. A practice send would look sent although nothing was emailed." }, { status: 400 });
  // Atomic claim before emailing (see /api/send): one winner per approved version of the text.
  const claim = await db.channelPartner.updateMany({
    where: { id: p.id, sentAt: null, sendMode: null, status: "approved_to_send", updatedAt: p.updatedAt },
    data: { sendMode: "sending" },
  });
  if (claim.count !== 1) return NextResponse.json({ error: "This email is already being sent, was just sent, or was changed a moment ago. Refresh and check." }, { status: 409 });
  const release = () => db.channelPartner.updateMany({ where: { id: p.id, sentAt: null, sendMode: "sending" }, data: { sendMode: null } });

  let mode: "resend" | "dry_run" = "dry_run";
  let resendId: string | null = null;
  if (key) {
    try {
      const { data, error } = await new Resend(key).emails.send(
        { from: process.env.RESEND_FROM || "Sortment <onboarding@resend.dev>", to: [p.pocEmail], subject: p.draftSubject, text: p.draftBody },
        { idempotencyKey: `partner-${p.id}-${p.updatedAt.getTime()}` },
      );
      if (error) { await release(); return NextResponse.json({ error: `Resend: ${error.message}` }, { status: 502 }); }
      mode = "resend";
      resendId = data?.id ?? null;
    } catch (e) {
      await release();
      return NextResponse.json({ error: `Resend could not be reached: ${(e as Error).message}` }, { status: 502 });
    }
  }
  await db.channelPartner.update({ where: { id: p.id }, data: { status: "contacted", sentAt: new Date(), sendMode: mode, resendId } });
  return NextResponse.json({ ok: true, mode, to: p.pocEmail, resendId });
}
