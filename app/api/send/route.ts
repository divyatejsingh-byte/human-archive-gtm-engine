import { NextResponse } from "next/server";
import { Resend } from "resend";
import { db } from "@/lib/db";
import { isQuarantined } from "@/lib/types";
import { setContacted } from "@/lib/funnel";
import { strictMode } from "@/lib/strict";

/**
 * Body: { companyId }
 * HARD GUARD: nothing is sent unless the draft is human-verified AND the recipient's
 * Hunter verification_status is "valid" or "accept_all" (invalid/unknown are quarantined).
 * All checks read the DB, never the request body.
 */
export async function POST(req: Request) {
  const { companyId } = (await req.json().catch(() => ({}))) as { companyId?: string };
  if (!companyId) return NextResponse.json({ error: "companyId required" }, { status: 400 });

  const company = await db.company.findUnique({ where: { id: companyId }, include: { draft: true, contacts: true } });
  const draft = company?.draft;
  if (!company || !draft) return NextResponse.json({ error: "No draft for this company" }, { status: 404 });
  if (company.rejected) return NextResponse.json({ error: "Lead was rejected" }, { status: 403 });
  if (draft.sentAt) return NextResponse.json({ error: "Already sent" }, { status: 409 });
  if (draft.humanVerified !== true) return NextResponse.json({ error: "Blocked: draft is not human-verified" }, { status: 403 });

  const contact = company.contacts.find((c) => c.id === draft.contactId) ?? company.contacts.find((c) => c.isPrimary);
  if (!contact) return NextResponse.json({ error: "Blocked: no recipient contact" }, { status: 400 });
  // Quarantine: only "valid" and "accept_all" may be sent to. "invalid" and "unknown" are blocked.
  if (isQuarantined(contact.verificationStatus))
    return NextResponse.json(
      { error: `Blocked: recipient is quarantined (Hunter verification: ${contact.verificationStatus}). Only valid or accept_all can be sent.` },
      { status: 403 },
    );

  const key = process.env.RESEND_API_KEY;
  if (!key && strictMode())
    return NextResponse.json({ error: "Real-data mode: sending needs RESEND_API_KEY. A practice send would be recorded as contacted even though nothing was emailed." }, { status: 400 });
  let mode: "resend" | "dry_run" = "dry_run";
  let resendId: string | null = null;
  if (key) {
    const { data, error } = await new Resend(key).emails.send({
      from: process.env.RESEND_FROM || "Sortment <onboarding@resend.dev>",
      to: [contact.email],
      subject: draft.subject,
      text: draft.body, // plain text only
    });
    if (error) return NextResponse.json({ error: `Resend: ${error.message}` }, { status: 502 });
    mode = "resend";
    resendId = data?.id ?? null;
  }

  const now = new Date();
  await db.draft.update({ where: { companyId }, data: { sentAt: now, sendMode: mode, resendId } });
  await setContacted(companyId, now); // funnel: qualified -> contacted
  return NextResponse.json({ ok: true, mode, to: contact.email, resendId });
}
