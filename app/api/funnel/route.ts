import { NextResponse } from "next/server";
import { funnelMetrics } from "@/lib/funnel";

export const dynamic = "force-dynamic";

/** Executive funnel: reached/current counts, 7-day deltas, stage conversion rates, vertical and source breakdowns. */
export async function GET() {
  return NextResponse.json(await funnelMetrics());
}
