import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { setContacted, stageRank } from "@/lib/funnel";
import { readBody, str } from "@/lib/http";

/**
 * Manual funnel controls. Body: { companyId, action, note?, estimatedDealValue? }
 *  contacted : you sent the approved copy yourself (Gmail/Outlook). Requires a human-approved draft; records contacted_at
 *              and locks the draft as sent (sendMode "manual") so it can't also be sent via Resend.
 *  converted : positive reply / meeting / pilot. Requires stage "contacted". Records converted_at, conversion_note, estimated_deal_value.
 *  unconvert : undo a mistaken conversion (back to contacted).
 * ("Approve & Send" moves a lead to contacted automatically inside /api/send.)
 */
export async function POST(req: Request) {
  const b = await readBody(req);
  const companyId = typeof b.companyId === "string" ? b.companyId : "";
  const action = typeof b.action === "string" ? b.action : "";
  const estimatedDealValue = b.estimatedDealValue as number | string | null | undefined;
  if (!companyId || !action) return NextResponse.json({ error: "companyId and action required" }, { status: 400 });
  const c = await db.company.findUnique({ where: { id: companyId }, include: { draft: true } });
  if (!c) return NextResponse.json({ error: "Lead not found" }, { status: 404 });

  if (action === "contacted") {
    if (stageRank(c.stage) >= stageRank("contacted")) return NextResponse.json({ error: `Already ${c.stage}` }, { status: 409 });
    if (c.stage !== "qualified") return NextResponse.json({ error: "Only qualified leads can be marked contacted" }, { status: 409 });
    if (!c.draft?.humanVerified) return NextResponse.json({ error: "Approve the draft first (human verification is required)" }, { status: 403 });
    const now = new Date();
    await db.draft.update({ where: { companyId }, data: { sentAt: c.draft.sentAt ?? now, sendMode: c.draft.sendMode ?? "manual", queued: false } });
    await setContacted(companyId, now);
    return NextResponse.json({ ok: true, stage: "contacted" });
  }

  if (action === "converted") {
    if (c.stage !== "contacted") return NextResponse.json({ error: "Only contacted leads can be marked converted" }, { status: 409 });
    let value: number | null = null;
    if (estimatedDealValue !== undefined && estimatedDealValue !== null && estimatedDealValue !== "") {
      value = typeof estimatedDealValue === "number" || typeof estimatedDealValue === "string" ? Number(estimatedDealValue) : NaN;
      if (!Number.isFinite(value) || value < 0 || value > 1e12) return NextResponse.json({ error: "estimatedDealValue must be a number from 0 to 1,000,000,000,000" }, { status: 400 });
    }
    await db.company.update({
      where: { id: companyId },
      data: { stage: "converted", convertedAt: new Date(), conversionNote: str(b.note, 2000) || null, estimatedDealValue: value },
    });
    return NextResponse.json({ ok: true, stage: "converted" });
  }

  if (action === "unconvert") {
    if (c.stage !== "converted") return NextResponse.json({ error: "Lead is not converted" }, { status: 409 });
    await db.company.update({ where: { id: companyId }, data: { stage: "contacted", convertedAt: null, conversionNote: null, estimatedDealValue: null } });
    return NextResponse.json({ ok: true, stage: "contacted" });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
