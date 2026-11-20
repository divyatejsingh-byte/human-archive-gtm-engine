import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { analyzeCompany } from "@/lib/analyze";
import { getIcp } from "@/lib/icp";

export const maxDuration = 300;

/**
 * Body: { companyIds?: string[]; reuseFacts?: boolean }
 * Stage 1 extracts neutral facts from the stored scrape; stage 2 scores them against the active IcpConfig.
 * Omit ids to analyze every scraped company that has no analysis yet. reuseFacts skips stage 1.
 */
export async function POST(req: Request) {
  const { companyIds, reuseFacts } = (await req.json().catch(() => ({}))) as { companyIds?: string[]; reuseFacts?: boolean };
  const icp = await getIcp();
  const targets = companyIds?.length
    ? companyIds
    : (await db.company.findMany({ where: { analyzedAt: null, snapshots: { some: {} } }, select: { id: true } })).map((c) => c.id);
  const results = [];
  for (const id of targets) {
    try {
      const { facts, qualification, mode } = await analyzeCompany(id, { icp, reuseFacts: !!reuseFacts });
      results.push({ id, mode, facts, ...qualification });
    } catch (e) {
      results.push({ id, error: (e as Error).message });
    }
  }
  return NextResponse.json({ results });
}
