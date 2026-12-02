import { NextResponse } from "next/server";
import { publicError } from "@/lib/http";
import { addCustomCompany, checkDomain, cleanEntry, CustomMode } from "@/lib/custom";

export const maxDuration = 120;
export const dynamic = "force-dynamic";

/** Live duplicate check for the form: ?domain=https://www.acme.com/about → { domain: "acme.com", exists, existing } */
export async function GET(req: Request) {
  return NextResponse.json(await checkDomain(new URL(req.url).searchParams.get("domain") ?? ""));
}

/**
 * Body: { entry: {company_name, domain, vertical?, custom_context?, poc_name?, poc_title?, poc_email?}, mode: "full" | "fast", updateExisting?: boolean }
 *  full: queue for scrape → merged analysis → Hunter (if it clears the ICP gate) → draft
 *  fast: mark qualified now, skip scrape, run Hunter (verifier / finder / domain-search) and draft immediately
 * If the domain already exists the call returns 409 unless updateExisting is true.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { entry?: Record<string, unknown>; mode?: CustomMode; updateExisting?: boolean };
  if (body.mode !== "full" && body.mode !== "fast") return NextResponse.json({ errors: ['mode must be "full" or "fast"'] }, { status: 400 });
  const { entry, errors, warnings } = await cleanEntry(body.entry ?? {});
  if (!entry) return NextResponse.json({ errors }, { status: 400 });
  try {
    const r = await addCustomCompany(entry, body.mode, { updateExisting: !!body.updateExisting });
    if (r.status === "exists")
      return NextResponse.json({ exists: true, companyId: r.companyId, error: `${entry.domain} already exists. Confirm "update existing" to merge your context and re-run.` }, { status: 409 });
    return NextResponse.json({ ...r, warnings: [...warnings, ...r.warnings] });
  } catch (e) {
    return NextResponse.json({ error: publicError(e) }, { status: 500 });
  }
}
