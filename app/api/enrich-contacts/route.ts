import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { enrichCompany } from "@/lib/hunter";
import { getIcp } from "@/lib/icp";

export const maxDuration = 300;

/**
 * Body: { companyIds?: string[]; force?: boolean }
 * Omit ids to enrich every not-yet-enriched company with icp_score >= pass_threshold.
 * Already-enriched domains are skipped (no credits) unless force=true.
 */
export async function POST(req: Request) {
  const { companyIds, force } = (await req.json().catch(() => ({}))) as { companyIds?: string[]; force?: boolean };
  const icp = await getIcp();
  const targets = companyIds?.length
    ? companyIds
    : (await db.company.findMany({
        where: { shortlistStatus: "shortlisted", icpScore: { gte: icp.pass_threshold }, hunterEnrichedAt: null, sectorKey: null }, // industry-search leads are looked up on demand from their own page
        select: { id: true },
      })).map((c) => c.id);
  const results = [];
  for (const id of targets) {
    try {
      results.push({ id, ...(await enrichCompany(id, { force: !!force })) });
    } catch (e) {
      results.push({ id, error: (e as Error).message });
    }
  }
  return NextResponse.json({ results });
}
