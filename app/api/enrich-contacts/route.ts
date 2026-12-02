import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { enrichCompany } from "@/lib/hunter";
import { readBody, strList, publicError } from "@/lib/http";
import { getIcp } from "@/lib/icp";
import { withLock } from "@/lib/locks";

export const maxDuration = 300;

/**
 * Body: { companyIds?: string[]; force?: boolean }
 * Omit ids to enrich every not-yet-enriched company with icp_score >= pass_threshold.
 * Already-enriched domains are skipped (no credits) unless force=true.
 */
export async function POST(req: Request) {
  const b = await readBody(req);
  const ids = strList(b.companyIds, 50, 64);
  const force = !!b.force;
  if (!ids.length && force) return NextResponse.json({ error: "force needs companyIds (it would re-spend Hunter credits on every lead)." }, { status: 400 });
  const icp = await getIcp();
  const targets = ids.length
    ? ids
    : (await db.company.findMany({
        where: { rejected: false, shortlistStatus: "shortlisted", icpScore: { gte: icp.pass_threshold }, hunterEnrichedAt: null, sectorKey: null }, // industry-search leads are looked up on demand from their own page
        select: { id: true },
        take: 50,
      })).map((c) => c.id);
  const results = [];
  for (const id of targets) {
    try {
      results.push({ id, ...(await withLock(`company:${id}`, () => enrichCompany(id, { force }))) });
    } catch (e) {
      results.push({ id, error: publicError(e) });
    }
  }
  return NextResponse.json({ results });
}
