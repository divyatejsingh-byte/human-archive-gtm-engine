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
  // The approved text belongs to the recipient the reviewer saw. If a re-lookup replaced that contact, do not quietly send to somebody else.
  if (draft.contactId && !company.contacts.some((c) => c.id === draft.contactId))
    return NextResponse.json({ error: "Blocked: the contact this email was approved for no longer exists (a new lookup replaced it). Review the draft again and re-approve." }, { status: 409 });
  if (!contact) return NextResponse.json({ error: "Blocked: no recipient contact" }, { status: 400 });
  if (contact.source === "mock") return NextResponse.json({ error: "Blocked: this contact is a made-up practice address, not a real person." }, { status: 403 });
  // Quarantine: only "valid" and "accept_all" may be sent to. "invalid" and "unknown" are blocked.
  if (isQuarantined(contact.verificationStatus))
    return NextResponse.json(
      { error: `Blocked: recipient is quarantined (Hunter verification: ${contact.verificationStatus}). Only valid or accept_all can be sent.` },
      { status: 403 },
    );

  const key = process.env.RESEND_API_KEY;
  if (!key && strictMode())
    return NextResponse.json({ error: "Real-data mode: sending needs RESEND_API_KEY. A practice send would be recorded as contacted even though nothing was emailed." }, { status: 400 });
  // Claim the draft atomically BEFORE emailing. Two clicks (or two tabs) can both pass the checks above; only one can flip sendMode from null to "sending",
  // and the claim also fails if the text was edited after we read it (updatedAt moved), so exactly the approved text goes out, exactly once.
  const claim = await db.draft.updateMany({
    where: { companyId, sentAt: null, sendMode: null, humanVerified: true, updatedAt: draft.updatedAt },
    data: { sendMode: "sending" },
  });
  if (claim.count !== 1) return NextResponse.json({ error: "This email is already being sent, was just sent, or was edited a moment ago. Refresh and check." }, { status: 409 });
  const release = () => db.draft.updateMany({ where: { companyId, sentAt: null, sendMode: "sending" }, data: { sendMode: null } });

  let mode: "resend" | "dry_run" = "dry_run";
  let resendId: string | null = null;
  if (key) {
    try {
      const { data, error } = await new Resend(key).emails.send(
        {
          from: process.env.RESEND_FROM || "Sortment <onboarding@resend.dev>",
          to: [contact.email],
          subject: draft.subject,
          text: draft.body, // plain text only
        },
        { idempotencyKey: `draft-${draft.id}-${draft.updatedAt.getTime()}` }, // a retry after a network error can never create a second email
      );
      if (error) { await release(); return NextResponse.json({ error: `Resend: ${error.message}` }, { status: 502 }); }
      mode = "resend";
      resendId = data?.id ?? null;
    } catch (e) {
      await release();
      return NextResponse.json({ error: `Resend could not be reached: ${(e as Error).message}` }, { status: 502 });
    }
  }

  const now = new Date();
  await db.draft.update({ where: { companyId }, data: { sentAt: now, sendMode: mode, resendId } });
  await setContacted(companyId, now); // funnel: qualified -> contacted
  return NextResponse.json({ ok: true, mode, to: contact.email, resendId });
}
