import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readBody, str } from "@/lib/http";

const MAX_SUBJECT = 300;
const MAX_BODY = 8000;
const oneLine = (s: string) => s.replace(/[\r\n]+/g, " "); // a subject is one line; a line break in it could confuse mail software

/** Body: { companyId, action: "approve" | "queue" | "reject" | "unreject", subject?, body? }
 *  approve / queue = human verification (sets human_verified). "queue" = approve only, no sending. */
export async function POST(req: Request) {
  const b = await readBody(req);
  const companyId = typeof b.companyId === "string" ? b.companyId : "";
  const action = typeof b.action === "string" ? b.action : "";
  if (!companyId || !action) return NextResponse.json({ error: "companyId and action required" }, { status: 400 });
  const lead = await db.company.findUnique({ where: { id: companyId }, select: { id: true, rejected: true } });
  if (!lead) return NextResponse.json({ error: "Lead not found" }, { status: 404 });

  if (action === "reject" || action === "unreject") {
    await db.company.update({ where: { id: companyId }, data: { rejected: action === "reject" } });
    if (action === "reject") await db.draft.updateMany({ where: { companyId, sentAt: null }, data: { humanVerified: false, approvedAt: null, queued: false } });
    return NextResponse.json({ ok: true });
  }

  if (action === "approve" || action === "queue") {
    if (lead.rejected) return NextResponse.json({ error: "This lead was rejected. Restore it first." }, { status: 409 });
    const d = await db.draft.findUnique({ where: { companyId } });
    if (!d) return NextResponse.json({ error: "No draft to approve" }, { status: 404 });
    if (d.sentAt || d.sendMode) return NextResponse.json({ error: "Already sent" }, { status: 409 });
    if (b.subject !== undefined && typeof b.subject !== "string") return NextResponse.json({ error: "subject must be text" }, { status: 400 });
    if (b.body !== undefined && typeof b.body !== "string") return NextResponse.json({ error: "body must be text" }, { status: 400 });
    const finalSubject = oneLine(str(b.subject ?? d.subject, MAX_SUBJECT + 1));
    const finalBody = str(b.body ?? d.body, MAX_BODY + 1);
    if (!finalSubject || !finalBody) return NextResponse.json({ error: "Subject and body cannot be empty" }, { status: 400 });
    if (finalSubject.length > MAX_SUBJECT || finalBody.length > MAX_BODY) return NextResponse.json({ error: `Too long: subject up to ${MAX_SUBJECT} and body up to ${MAX_BODY} characters.` }, { status: 400 });
    // Conditional write: if the email was sent a moment ago, nothing changes (the sent text must stay what was sent).
    const w = await db.draft.updateMany({
      where: { companyId, sentAt: null, sendMode: null },
      data: { subject: finalSubject, body: finalBody, humanVerified: true, approvedAt: new Date(), queued: action === "queue" },
    });
    if (w.count !== 1) return NextResponse.json({ error: "Already sent" }, { status: 409 });
    // Approving does NOT bring back a lead somebody rejected (that needs an explicit "unreject"); the screen only offers approve on live leads.
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
