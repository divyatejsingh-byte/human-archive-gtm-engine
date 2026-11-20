import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { draftEmail, wordCount } from "@/lib/draft";

export const maxDuration = 120;

/** Generate / regenerate a draft. Body: { companyId, feedback? }. Regenerating resets human approval. */
export async function POST(req: Request) {
  const { companyId, feedback } = (await req.json().catch(() => ({}))) as { companyId?: string; feedback?: string };
  if (!companyId) return NextResponse.json({ error: "companyId required" }, { status: 400 });
  try {
    const existing = await db.draft.findUnique({ where: { companyId } });
    if (existing?.sentAt) return NextResponse.json({ error: "Already sent; cannot regenerate" }, { status: 409 });
    const { draft, mode, competitor } = await draftEmail(companyId, feedback);
    return NextResponse.json({ mode, words: wordCount(draft.email_body), competitor_wedge_used: competitor, draft });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

/** Save human edits. Editing clears any prior approval so the edited text must be re-verified. */
export async function PATCH(req: Request) {
  const { companyId, subject, body } = (await req.json().catch(() => ({}))) as { companyId?: string; subject?: string; body?: string };
  if (!companyId || typeof subject !== "string" || typeof body !== "string")
    return NextResponse.json({ error: "companyId, subject, body required" }, { status: 400 });
  const d = await db.draft.findUnique({ where: { companyId } });
  if (!d) return NextResponse.json({ error: "No draft" }, { status: 404 });
  if (d.sentAt) return NextResponse.json({ error: "Already sent" }, { status: 409 });
  const changed = d.subject !== subject || d.body !== body;
  await db.draft.update({
    where: { companyId },
    data: { subject, body, ...(changed ? { humanVerified: false, approvedAt: null, queued: false } : {}) },
  });
  return NextResponse.json({ ok: true, reapprovalRequired: changed && d.humanVerified });
}
