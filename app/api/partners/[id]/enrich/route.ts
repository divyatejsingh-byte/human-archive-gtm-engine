import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { enrichPartner } from "@/lib/enrichment-waterfall";
import { publicError } from "@/lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * "Get Email & Phone" for ONE qualified partner (score 60+). Runs the Hunter-to-Apollo waterfall on request only.
 * A contact that already has an email and a phone, or that was already tried with both providers, returns what is saved with zero API calls.
 */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!(await db.channelPartner.findUnique({ where: { id }, select: { id: true } }))) return NextResponse.json({ error: "Partner not found" }, { status: 404 });
  try {
    const { result, saved } = await enrichPartner(id);
    return NextResponse.json({
      ok: true, saved, cached: result.cached, calls: result.calls, hunterExhausted: result.hunterExhausted, notes: result.notes,
      email: result.email, emailStatus: result.emailStatus, emailSource: result.emailSource, phone: result.phone, phoneSource: result.phoneSource,
    });
  } catch (e) {
    const m = publicError(e);
    return NextResponse.json({ error: m }, { status: /already running/.test(m) ? 409 : 400 });
  }
}
