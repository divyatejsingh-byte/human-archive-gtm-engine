import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { runPipeline } from "@/lib/pipeline";

export const maxDuration = 300;

/** Body: { companyIds?: string[]; force?: boolean; reenrich?: boolean } — analyze → enrich → draft, skipping completed steps. */
export async function POST(req: Request) {
  const { companyIds, force, reenrich } = (await req.json().catch(() => ({}))) as { companyIds?: string[]; force?: boolean; reenrich?: boolean };
  const ids = companyIds?.length ? companyIds : (await db.company.findMany({ where: { rejected: false, sectorKey: null }, select: { id: true } })).map((c) => c.id);
  const results = [];
  for (const id of ids) {
    try {
      results.push(await runPipeline(id, { force: !!force, reenrich: !!reenrich }));
    } catch (e) {
      results.push({ companyId: id, log: [`error: ${(e as Error).message}`] });
    }
  }
  return NextResponse.json({ results });
}
