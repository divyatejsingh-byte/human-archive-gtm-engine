import { NextResponse } from "next/server";
import { publicError, readBody } from "@/lib/http";
import { MAX_FIND_PARTNERS, startPartnerDiscovery } from "@/lib/partner-discovery";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Body: { count?: number } (default and maximum 10).
 * Searches Hunter Discover, Serper and Gemini for US agencies in your ICP industries, drops every brand already known (leads, scans,
 * industry searches, partners), and queues the new ones. Scanning happens a partner at a time through /api/partners/step.
 */
export async function POST(req: Request) {
  const n = Number((await readBody(req)).count);
  try {
    return NextResponse.json({ ...(await startPartnerDiscovery({ count: Number.isFinite(n) ? n : undefined })), max: MAX_FIND_PARTNERS });
  } catch (e) {
    return NextResponse.json({ error: publicError(e) }, { status: 409 });
  }
}
