/** Data-warehouse highlight: informational only, never an elimination criterion. */
export function DwBadge({ has, note, long }: { has: string | null | undefined; note?: string | null; long?: boolean }) {
  if (has === "yes")
    return (
      <span className={`pill pill-ok ${long ? "!rounded-2xl whitespace-normal break-words" : "whitespace-nowrap"}`} title={`Data warehouse detected${note ? `: ${note}` : ""}`}>
        {long ? `Data warehouse${note ? ` · ${note}` : ""}` : "DW ✓"}
      </span>
    );
  return (
    <span className={`pill pill-neutral ${long ? "!rounded-2xl whitespace-normal" : "whitespace-nowrap"}`} title="No data-warehouse signal found in the scraped pages or search snippets. Absence of evidence, not proof.">
      {long ? "No data-warehouse signal" : "No DW"}
    </span>
  );
}

export const fmtRevenue = (m: number | null | undefined) =>
  m == null ? "unknown" : m >= 1000 ? `$${(m / 1000).toFixed(1)}B` : `$${Math.round(m)}M`;

/** Plain-language name for an email verification status. */
export const verifLabel = (v?: string | null) =>
  v === "valid" ? "Verified" : v === "accept_all" ? "Likely OK" : v === "invalid" ? "Bad address" : "Unconfirmed";
