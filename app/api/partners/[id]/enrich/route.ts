import { NextResponse } from "next/server";
import { enrichPartner } from "@/lib/enrichment-waterfall";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * "Get Email & Phone" for ONE qualified partner (score 60+). Runs the Hunter-to-Apollo waterfall on request only.
 * A contact that already has an email and a phone, or that was already tried with both providers, returns what is saved with zero API calls.
 */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const { result, saved } = await enrichPartner(id);
    return NextResponse.json({
      ok: true, saved, cached: result.cached, calls: result.calls, hunterExhausted: result.hunterExhausted, notes: result.notes,
      email: result.email, emailStatus: result.emailStatus, emailSource: result.emailSource, phone: result.phone, phoneSource: result.phoneSource,
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
