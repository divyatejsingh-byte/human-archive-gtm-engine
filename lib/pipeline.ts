import { db } from "./db";
import { analyzeCompany } from "./analyze";
import { enrichCompany } from "./hunter";
import { draftEmail } from "./draft";
import { getIcp } from "./icp";

/**
 * Runs whichever steps are still missing for a company: analyze -> enrich (only if icp >= threshold) -> draft.
 * `force` re-analyzes and re-drafts. Re-running Hunter additionally requires `reenrich` (it spends credits).
 */
export async function runPipeline(companyId: string, opts: { force?: boolean; reenrich?: boolean } = {}) {
  const log: string[] = [];
  const icp = await getIcp();
  let c = await db.company.findUniqueOrThrow({ where: { id: companyId }, include: { contacts: true, draft: true } });

  if (opts.force || !c.analyzedAt) {
    const { qualification: q, mode } = await analyzeCompany(companyId); // picks the right ICP itself (industry-search leads use their own)
    log.push(`analyzed (${mode}): ${q.icp_score} → ${q.shortlist_status}`);
    c = await db.company.findUniqueOrThrow({ where: { id: companyId }, include: { contacts: true, draft: true } });
  }
  if (c.shortlistStatus !== "shortlisted" || (!c.manuallyQualified && (c.icpScore ?? 0) < icp.pass_threshold))
    return { companyId, log: [...log, `ICP ${c.icpScore ?? "?"} < ${icp.pass_threshold} or disqualified; no Hunter call`] };

  if (opts.reenrich || !c.hunterEnrichedAt) {
    const r = await enrichCompany(companyId, { force: !!opts.reenrich });
    log.push(`enriched (${r.mode}): ${r.contacts} contact(s)${r.notes.length ? " — " + r.notes.join("; ") : ""}`);
    c = await db.company.findUniqueOrThrow({ where: { id: companyId }, include: { contacts: true, draft: true } });
  }
  if (!c.contacts.length) return { companyId, log: [...log, "no contacts; stopped"] };

  if (opts.force || !c.draft) {
    const { mode } = await draftEmail(companyId);
    log.push(`drafted (${mode})`);
  }
  return { companyId, log };
}
