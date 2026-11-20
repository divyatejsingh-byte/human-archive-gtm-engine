import { NextResponse } from "next/server";
import { db } from "@/lib/db";

/** Body: { companyId, action: "approve" | "queue" | "reject" | "unreject", subject?, body? }
 *  approve / queue = human verification (sets human_verified). "queue" = approve only, no sending. */
export async function POST(req: Request) {
  const { companyId, action, subject, body } = (await req.json().catch(() => ({}))) as {
    companyId?: string; action?: string; subject?: string; body?: string;
  };
  if (!companyId || !action) return NextResponse.json({ error: "companyId and action required" }, { status: 400 });

  if (action === "reject" || action === "unreject") {
    await db.company.update({ where: { id: companyId }, data: { rejected: action === "reject" } });
    if (action === "reject") await db.draft.updateMany({ where: { companyId, sentAt: null }, data: { humanVerified: false, approvedAt: null, queued: false } });
    return NextResponse.json({ ok: true });
  }

  if (action === "approve" || action === "queue") {
    const d = await db.draft.findUnique({ where: { companyId } });
    if (!d) return NextResponse.json({ error: "No draft to approve" }, { status: 404 });
    if (d.sentAt) return NextResponse.json({ error: "Already sent" }, { status: 409 });
    const finalSubject = (subject ?? d.subject).trim();
    const finalBody = (body ?? d.body).trim();
    if (!finalSubject || !finalBody) return NextResponse.json({ error: "Subject and body cannot be empty" }, { status: 400 });
    await db.draft.update({
      where: { companyId },
      data: { subject: finalSubject, body: finalBody, humanVerified: true, approvedAt: new Date(), queued: action === "queue" },
    });
    await db.company.update({ where: { id: companyId }, data: { rejected: false } });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
