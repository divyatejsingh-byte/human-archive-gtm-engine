import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { enrichPartner } from "@/lib/enrichment-waterfall";
import { QUALIFY_SCORE } from "@/lib/partner-logic";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MAX_BULK = 5;

/**
 * Bulk "Get Email & Phone". Body: { ids?: string[] } (at most 5 per call); with no ids it takes the next qualified partners that are not
 * complete yet. Each partner goes through the same Hunter-to-Apollo waterfall and the same once-per-provider rule, one after another.
 */
export async function POST(req: Request) {
  const { ids } = (await req.json().catch(() => ({}))) as { ids?: string[] };
  const targets = ids?.length
    ? ids.slice(0, MAX_BULK)
    : (await db.channelPartner.findMany({
        where: { partnerFitScore: { gte: QUALIFY_SCORE }, status: { in: ["qualified", "approved_to_send"] }, OR: [{ hunterLookupDone: false }, { apolloLookupDone: false }], AND: [{ OR: [{ pocEmail: null }, { pocPhone: null }] }] },
        orderBy: { partnerFitScore: "desc" }, take: MAX_BULK, select: { id: true },
      })).map((p) => p.id);
  const results: { id: string; ok: boolean; cached?: boolean; email?: string | null; phone?: string | null; calls?: { hunter: number; apollo: number }; notes?: string[]; error?: string }[] = [];
  for (const id of targets) {
    try {
      const { result } = await enrichPartner(id);
      results.push({ id, ok: true, cached: result.cached, email: result.email, phone: result.phone, calls: result.calls, notes: result.notes });
    } catch (e) { results.push({ id, ok: false, error: (e as Error).message }); }
  }
  const remaining = await db.channelPartner.count({
    where: { partnerFitScore: { gte: QUALIFY_SCORE }, status: { in: ["qualified", "approved_to_send"] }, OR: [{ hunterLookupDone: false }, { apolloLookupDone: false }], AND: [{ OR: [{ pocEmail: null }, { pocPhone: null }] }] },
  });
  return NextResponse.json({ results, processed: results.length, remaining });
}
