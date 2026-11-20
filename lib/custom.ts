import { db } from "./db";
import { draftEmail } from "./draft";
import { enrichCompany } from "./hunter";
import { reconcileStages } from "./funnel";
import { getIcp } from "./icp";
import { isValidDomain, rootDomain } from "./scraper";

export type CustomMode = "full" | "fast";
export interface CustomEntry {
  company_name: string;
  domain: string; // already normalized to the root domain
  vertical: string | null; // a configured vertical key, or null = let the pipeline classify
  custom_context: string | null;
  poc_name: string | null;
  poc_title: string | null;
  poc_email: string | null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Validate + normalize one raw entry (from the form or a CSV row). Accepts a vertical key or its label. */
export async function cleanEntry(raw: Record<string, unknown>): Promise<{ entry?: CustomEntry; errors: string[]; warnings: string[] }> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const name = s(raw.company_name);
  const rawDomain = s(raw.domain);
  if (!name) errors.push("company_name is required");
  if (!rawDomain) errors.push("domain is required");
  const domain = rawDomain ? rootDomain(rawDomain) : "";
  if (rawDomain && !isValidDomain(domain)) errors.push(`"${rawDomain}" is not a valid domain`);
  if (domain && rawDomain && domain !== rawDomain.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, ""))
    warnings.push(`Normalized "${rawDomain}" to root domain ${domain}`);

  const email = s(raw.poc_email).toLowerCase();
  if (email && !EMAIL_RE.test(email)) errors.push(`poc_email "${email}" is not a valid email`);

  let vertical: string | null = null;
  const v = s(raw.vertical);
  if (v) {
    const icp = await getIcp();
    const hit = icp.target_verticals.find((x) => x.key === v.toLowerCase() || x.label.toLowerCase() === v.toLowerCase());
    if (hit) vertical = hit.key;
    else if (/^other/i.test(v)) vertical = "other";
    else { vertical = "other"; warnings.push(`Unknown vertical "${v}"; using "other"`); }
  }
  if (errors.length) return { errors, warnings };
  return {
    errors,
    warnings,
    entry: {
      company_name: name,
      domain,
      vertical,
      custom_context: s(raw.custom_context) || null,
      poc_name: s(raw.poc_name) || null,
      poc_title: s(raw.poc_title) || null,
      poc_email: email || null,
    },
  };
}

export async function checkDomain(input: string) {
  const domain = input.trim() ? rootDomain(input) : "";
  if (!domain || !isValidDomain(domain)) return { domain, valid: false, exists: false };
  const c = await db.company.findUnique({ where: { domain }, include: { draft: true, _count: { select: { snapshots: true } } } });
  const q = await db.scrapeQueue.findUnique({ where: { domain } });
  return {
    domain,
    valid: true,
    exists: !!c || !!q,
    existing: c && {
      name: c.name,
      source: c.source,
      analyzed: !!c.analyzedAt,
      scraped: c._count.snapshots > 0,
      enriched: !!c.hunterEnrichedAt,
      hasDraft: !!c.draft,
      sent: !!c.draft?.sentAt,
    },
    queueStatus: q?.status ?? null,
  };
}

export interface AddResult {
  status: "created" | "updated" | "exists";
  companyId?: string;
  domain: string;
  mode: CustomMode;
  queued?: boolean;
  steps: string[];
  warnings: string[];
}

export async function addCustomCompany(entry: CustomEntry, mode: CustomMode, opts: { updateExisting?: boolean } = {}): Promise<AddResult> {
  const steps: string[] = [];
  const warnings: string[] = [];
  const existing = await db.company.findUnique({ where: { domain: entry.domain }, include: { draft: true } });
  if (existing && !opts.updateExisting) return { status: "exists", companyId: existing.id, domain: entry.domain, mode, steps, warnings };

  const data = {
    name: entry.company_name,
    source: "custom_entry",
    customContext: entry.custom_context,
    pocName: entry.poc_name,
    pocTitle: entry.poc_title,
    pocEmail: entry.poc_email,
    ...(entry.vertical ? { vertical: entry.vertical } : {}),
  };
  const company = existing
    ? await db.company.update({ where: { id: existing.id }, data })
    : await db.company.create({ data: { domain: entry.domain, ...data } });

  if (mode === "full") {
    // Queue for web/news scraping. The worker merges custom_context with scraped evidence, then (if the lead scores
    // above the threshold) finds/verifies the POC and drafts. Dedupe: one queue row per domain, ever.
    const q = await db.scrapeQueue.findUnique({ where: { domain: entry.domain } });
    if (!q) {
      await db.scrapeQueue.create({ data: { domain: entry.domain, companyId: company.id } });
      steps.push("queued for scraping (run the batch to process it)");
    } else if (q.status === "failed") {
      await db.scrapeQueue.update({ where: { id: q.id }, data: { status: "queued", attempts: 0, lastError: null, notBefore: null } });
      steps.push("previous attempt had failed; re-queued");
    } else {
      warnings.push(`Domain already in the queue (${q.status}); not queued twice`);
    }
    return { status: existing ? "updated" : "created", companyId: company.id, domain: entry.domain, mode, queued: true, steps, warnings };
  }

  // Fast-track: human vouches for the lead. Mark qualified now, skip scraping/scoring, go straight to Hunter + draft.
  await db.company.update({
    where: { id: company.id },
    data: {
      shortlistStatus: "shortlisted",
      manuallyQualified: true,
      rejected: false,
      analyzedAt: company.analyzedAt ?? new Date(),
      vertical: entry.vertical ?? company.vertical ?? "other",
      rationale: "Manually qualified via custom entry (fast-track); automated scoring skipped.",
    },
  });
  await reconcileStages([company.id]); // funnel: -> qualified (Fast-Track counts as qualified immediately)
  steps.push("marked qualified (source = custom_entry)");

  try {
    const r = await enrichCompany(company.id);
    steps.push(
      r.skipped
        ? "Hunter skipped: domain already enriched (0 credits)"
        : `Hunter (${r.mode}): ${entry.poc_email ? "email-verifier" : entry.poc_name ? "email-finder + verifier" : "domain-search + verifier"} → ${r.contacts} contact(s)${r.notes.length ? ` — ${r.notes.join("; ")}` : ""}`,
    );
  } catch (e) {
    warnings.push(`Hunter step failed: ${(e as Error).message}`);
  }

  if (existing?.draft?.sentAt) {
    warnings.push("An email was already sent to this company; draft not regenerated");
  } else {
    try {
      const { mode: m } = await draftEmail(company.id);
      steps.push(`draft generated (${m}) from your custom context`);
    } catch (e) {
      warnings.push(`Draft step failed: ${(e as Error).message}`);
    }
  }
  return { status: existing ? "updated" : "created", companyId: company.id, domain: entry.domain, mode, steps, warnings };
}

export const BULK_LIMITS = { full: 500, fast: 25 } as const;
