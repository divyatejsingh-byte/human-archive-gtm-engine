import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { enrichLead } from "@/lib/enrichment-waterfall";
import { publicError } from "@/lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** "Get Email & Phone" for a direct lead: the same Hunter-to-Apollo waterfall and once-per-provider rule as the Channel Partners tab. */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!(await db.company.findUnique({ where: { id }, select: { id: true } }))) return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  try {
    const { result, saved } = await enrichLead(id);
    return NextResponse.json({ ok: true, saved, cached: result.cached, calls: result.calls, hunterExhausted: result.hunterExhausted, notes: result.notes, email: result.email, emailStatus: result.emailStatus, emailSource: result.emailSource, phone: result.phone, phoneSource: result.phoneSource });
  } catch (e) {
    const m = publicError(e);
    return NextResponse.json({ error: m }, { status: /already running/.test(m) ? 409 : 400 });
  }
}
