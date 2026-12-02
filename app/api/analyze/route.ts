import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { analyzeCompany } from "@/lib/analyze";
import { readBody, strList, publicError } from "@/lib/http";
import { getIcp } from "@/lib/icp";

export const maxDuration = 300;

/**
 * Body: { companyIds?: string[]; reuseFacts?: boolean }
 * Stage 1 extracts neutral facts from the stored scrape; stage 2 scores them against the active IcpConfig.
 * Omit ids to analyze every scraped company that has no analysis yet. reuseFacts skips stage 1.
 */
export async function POST(req: Request) {
  const b = await readBody(req);
  const ids = strList(b.companyIds, 50, 64);
  const reuseFacts = !!b.reuseFacts;
  // Industry-search leads are scored against their own industry's ICP, which analyzeCompany picks itself when no ICP is passed in.
  const targets = ids.length
    ? ids
    : (await db.company.findMany({ where: { analyzedAt: null, snapshots: { some: {} }, sectorKey: null }, select: { id: true }, take: 50 })).map((c) => c.id);
  const icp = await getIcp();
  const results = [];
  const deadline = Date.now() + 270_000;
  for (const id of targets) {
    if (Date.now() > deadline) { results.push({ id, error: "not run: time budget reached, run again to continue" }); continue; }
    try {
      const sector = await db.company.findUnique({ where: { id }, select: { sectorKey: true } });
      const { facts, qualification, mode } = await analyzeCompany(id, { ...(sector?.sectorKey ? {} : { icp }), reuseFacts });
      results.push({ id, mode, facts, ...qualification });
    } catch (e) {
      results.push({ id, error: publicError(e) });
    }
  }
  return NextResponse.json({ results });
}
