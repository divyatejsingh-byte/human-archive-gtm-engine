import { EXACT_15_COLUMNS } from "@/config/human-archive";
import { csvCell } from "./csv";
import type { LeadRecord } from "./ha-types";

/**
 * Builds the exact 15-column Google Sheets Ready CSV in the exact required column order:
 * 1. Rank
 * 2. Company name + website
 * 3. Type of business
 * 4. City and number of sites
 * 5. Approx. number of hands-on workers
 * 6. Hands-on work we could record
 * 7. Why this company
 * 8. Person to contact
 * 9. Backup contact
 * 10. Source
 * 11. First channel
 * 12. Opening email / DM
 * 13. Priority
 * 14. Checked by you
 * 15. Edited by hand
 */
export function buildExact15ColumnCsv(leads: LeadRecord[]): string {
  const sorted = [...leads].sort((a, b) => (a.rank || 9999) - (b.rank || 9999) || b.totalScore - a.totalScore);
  const header = EXACT_15_COLUMNS.map(csvCell).join(",");
  const rows = sorted.map((lead, idx) => {
    const rankVal = lead.rank > 0 ? String(lead.rank) : String(idx + 1);
    const cols: string[] = [
      rankVal,
      lead.companyWebsiteDisplay,
      lead.businessType,
      lead.cityAndSites,
      lead.approxWorkers,
      lead.handsOnWork,
      lead.whyThisCompany,
      lead.personToContact,
      lead.backupContact,
      lead.source,
      lead.firstChannel,
      lead.openingOutreach,
      lead.priority,
      lead.checkedByYou ? "Yes" : "No",
      lead.editedByHand || "No",
    ];
    return cols.map(csvCell).join(",");
  });
  // UTF-8 BOM ensures Excel & Google Sheets open UTF-8 characters (like ₹, –, ~) cleanly
  return "\uFEFF" + [header, ...rows].join("\r\n");
}
