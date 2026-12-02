import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readBody, strList, publicError } from "@/lib/http";
import { withLock } from "@/lib/locks";
import { runPipeline } from "@/lib/pipeline";

export const maxDuration = 300;
const MAX_IDS = 50;

/** Body: { companyIds?: string[]; force?: boolean; reenrich?: boolean } — analyze → enrich → draft, skipping completed steps. */
export async function POST(req: Request) {
  const b = await readBody(req);
  const listed = strList(b.companyIds, MAX_IDS, 64); // distinct, bounded: a repeated or huge list could not re-spend paid calls
  // Forcing a redo of every lead at once would re-run every paid step; it must name the leads.
  if (!listed.length && (b.force || b.reenrich)) return NextResponse.json({ error: "force / reenrich needs companyIds (it would redo every lead)." }, { status: 400 });
  const ids = (listed.length ? listed : (await db.company.findMany({ where: { rejected: false, sectorKey: null }, select: { id: true }, take: MAX_IDS })).map((c) => c.id));
  const results = [];
  const deadline = Date.now() + 270_000; // stop cleanly before the 300 s platform limit instead of being killed mid-write
  for (const id of ids) {
    if (Date.now() > deadline) { results.push({ companyId: id, log: ["not run: time budget reached, run again to continue"] }); continue; }
    try {
      results.push(await withLock(`pipeline:${id}`, () => runPipeline(id, { force: !!b.force, reenrich: !!b.reenrich })));
    } catch (e) {
      results.push({ companyId: id, log: [`error: ${publicError(e)}`] });
    }
  }
  return NextResponse.json({ results });
}
