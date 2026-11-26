import { NextResponse } from "next/server";
import { enrichLead } from "@/lib/enrichment-waterfall";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** "Get Email & Phone" for a direct lead: the same Hunter-to-Apollo waterfall and once-per-provider rule as the Channel Partners tab. */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const { result, saved } = await enrichLead(id);
    return NextResponse.json({ ok: true, saved, cached: result.cached, calls: result.calls, hunterExhausted: result.hunterExhausted, notes: result.notes, email: result.email, emailStatus: result.emailStatus, emailSource: result.emailSource, phone: result.phone, phoneSource: result.phoneSource });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
