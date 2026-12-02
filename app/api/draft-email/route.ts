import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { draftEmail, wordCount } from "@/lib/draft";
import { publicError, readBody, str } from "@/lib/http";

export const maxDuration = 120;

/** Generate / regenerate a draft. Body: { companyId, feedback? }. Regenerating resets human approval. */
export async function POST(req: Request) {
  const b = await readBody(req);
  const companyId = typeof b.companyId === "string" ? b.companyId : "";
  const feedback = str(b.feedback, 1000) || undefined;
  if (!companyId) return NextResponse.json({ error: "companyId required" }, { status: 400 });
  if (!(await db.company.findUnique({ where: { id: companyId }, select: { id: true } }))) return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  try {
    const existing = await db.draft.findUnique({ where: { companyId } });
    if (existing?.sentAt) return NextResponse.json({ error: "Already sent; cannot regenerate" }, { status: 409 });
    const { draft, mode, competitor } = await draftEmail(companyId, feedback);
    return NextResponse.json({ mode, words: wordCount(draft.email_body), competitor_wedge_used: competitor, draft });
  } catch (e) {
    return NextResponse.json({ error: publicError(e) }, { status: /already sent/i.test((e as Error).message) ? 409 : 500 });
  }
}

/** Save human edits. Editing clears any prior approval so the edited text must be re-verified. */
export async function PATCH(req: Request) {
  const b = await readBody(req);
  const companyId = typeof b.companyId === "string" ? b.companyId : "";
  const { subject: rawSubject, body } = b;
  if (!companyId || typeof rawSubject !== "string" || typeof body !== "string")
    return NextResponse.json({ error: "companyId, subject, body required" }, { status: 400 });
  const subject = rawSubject.replace(/[\r\n]+/g, " "); // a subject is one line
  if (subject.length > 300 || body.length > 8000) return NextResponse.json({ error: "Too long: subject up to 300 and body up to 8000 characters." }, { status: 400 });
  const d = await db.draft.findUnique({ where: { companyId } });
  if (!d) return NextResponse.json({ error: "No draft" }, { status: 404 });
  if (d.sentAt || d.sendMode) return NextResponse.json({ error: "Already sent" }, { status: 409 });
  const changed = d.subject !== subject || d.body !== body;
  const w = await db.draft.updateMany({
    where: { companyId, sentAt: null, sendMode: null }, // if it went out a moment ago, the stored text must not change
    data: { subject, body, ...(changed ? { humanVerified: false, approvedAt: null, queued: false } : {}) },
  });
  if (w.count !== 1) return NextResponse.json({ error: "Already sent" }, { status: 409 });
  return NextResponse.json({ ok: true, reapprovalRequired: changed && d.humanVerified });
}
