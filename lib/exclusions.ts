import { domainStem } from "./brand";
import type { IcpCriteria } from "./icp";

/**
 * The ICP's exclusion rules, applied everywhere a company can enter or be judged (discovery, scoring).
 *  - excluded_domains: an exact domain or any domain of the same brand (kpmg.com also excludes kpmg.ca)
 *  - excluded_keywords: a whole word in the company name or domain (e.g. "university", "government")
 */
export function exclusionReason(c: Pick<IcpCriteria, "excluded_domains" | "excluded_keywords">, name: string | null | undefined, domain: string): string | null {
  const d = domain.toLowerCase().replace(/^www\./, "");
  const stem = domainStem(d);
  for (const ex of c.excluded_domains) {
    const e = ex.toLowerCase().replace(/^www\./, "");
    if (d === e || d.endsWith("." + e) || (stem.length >= 3 && domainStem(e) === stem)) return `On your exclusion list (${ex})`;
  }
  const hay = `${name ?? ""} ${d.replace(/[.-]/g, " ")}`.toLowerCase();
  for (const k of c.excluded_keywords) {
    const kw = k.toLowerCase().trim();
    if (kw && new RegExp(`(^|[^a-z0-9])${kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i").test(hay)) return `Name or domain contains an excluded word ("${k}")`;
  }
  return null;
}
