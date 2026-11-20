import { NextResponse } from "next/server";
import { addCustomCompany, BULK_LIMITS, cleanEntry, CustomMode } from "@/lib/custom";

export const maxDuration = 300;

/**
 * Body: { rows: Record<string,string>[]; mode: "full" | "fast" }
 * Bulk upload never touches existing domains (they are reported as skipped) and dedupes within the file.
 * full: up to 500 rows, just queued. fast: up to 25 rows per upload (each row makes live Hunter calls + a Gemini draft).
 */
export async function POST(req: Request) {
  const { rows, mode } = (await req.json().catch(() => ({}))) as { rows?: Record<string, unknown>[]; mode?: CustomMode };
  if (mode !== "full" && mode !== "fast") return NextResponse.json({ errors: ['mode must be "full" or "fast"'] }, { status: 400 });
  if (!Array.isArray(rows) || !rows.length) return NextResponse.json({ errors: ["rows required"] }, { status: 400 });
  if (rows.length > BULK_LIMITS[mode])
    return NextResponse.json({ errors: [`${mode === "fast" ? "Fast-track" : "Full pipeline"} uploads are limited to ${BULK_LIMITS[mode]} rows (got ${rows.length})`] }, { status: 400 });

  const seen = new Set<string>();
  const results: { row: number; domain?: string; status: string; detail?: string }[] = [];
  for (const [i, raw] of rows.entries()) {
    const n = i + 1;
    const { entry, errors } = await cleanEntry(raw);
    if (!entry) { results.push({ row: n, domain: String(raw.domain ?? ""), status: "invalid", detail: errors.join("; ") }); continue; }
    if (seen.has(entry.domain)) { results.push({ row: n, domain: entry.domain, status: "skipped", detail: "duplicate in file" }); continue; }
    seen.add(entry.domain);
    try {
      const r = await addCustomCompany(entry, mode, { updateExisting: false });
      results.push(
        r.status === "exists"
          ? { row: n, domain: entry.domain, status: "skipped", detail: "already in database" }
          : { row: n, domain: entry.domain, status: mode === "full" ? "queued" : "fast-tracked", detail: [...r.steps, ...r.warnings].join("; ") },
      );
    } catch (e) {
      results.push({ row: n, domain: entry.domain, status: "error", detail: (e as Error).message });
    }
  }
  const count = (st: string) => results.filter((r) => r.status === st).length;
  return NextResponse.json({ mode, summary: { added: count("queued") + count("fast-tracked"), skipped: count("skipped"), invalid: count("invalid"), errors: count("error") }, results });
}
