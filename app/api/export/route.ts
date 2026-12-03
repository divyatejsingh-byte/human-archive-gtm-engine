import { db } from "@/lib/db";
import { buildExact15ColumnCsv } from "@/lib/ha-csv";
import { serializeLead } from "@/lib/ha-serialize";

export const dynamic = "force-dynamic";

/**
 * 1-Click Export CSV & Google Sheets Ready Export with the EXACT 15 columns in EXACT order.
 * Discloses shortfall cleanly in response headers if fewer than 50 valid leads exist.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const runId = searchParams.get("runId");
  const format = searchParams.get("format") === "sheets" ? "sheets" : "csv";

  const rows = await db.lead.findMany({
    where: runId ? { runId, humanDisqualified: false } : { humanDisqualified: false },
    orderBy: [{ rank: "asc" }, { totalScore: "desc" }],
    take: 50,
  });

  const csv = buildExact15ColumnCsv(rows.map(serializeLead));
  const dateStr = new Date().toISOString().slice(0, 10);
  const filename =
    format === "sheets"
      ? `human-archive-google-sheets-${dateStr}.csv`
      : `human-archive-bd-ranked-${dateStr}.csv`;

  const shortfallNote =
    rows.length < 50
      ? `Shortfall disclosed: ${rows.length} of 50 valid leads available (no leads fabricated).`
      : "Complete 50-company ranked export.";

  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      "x-lead-count": String(rows.length),
      "x-shortfall-disclosure": shortfallNote,
      "cache-control": "private, no-store",
    },
  });
}
