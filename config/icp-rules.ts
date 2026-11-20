// Fallback ICP ruleset. On first run it is copied into the IcpConfig table; after that the DB row
// (edited in the "ICP Config" tab) is the source of truth. "Reset to defaults" restores this file.
//
// Current ICP: a company, agency or startup in TAXATION, COMPLIANCE, LEGAL or ACCOUNTING that
//   - has more than US$20M in annual revenue
//   - is based in the USA
//   - has at least 50 employees
//   - (highlight only, NOT an elimination criterion) has a data warehouse. This is extracted and shown on every lead
//     (hasDataWarehouse / dataWarehouseNote) but carries no weight in the score.

export interface IcpVertical {
  key: string;
  label: string;
  industry_context_prompt: string;
}
export interface IcpMetric {
  id: string;
  name: string;
  description: string;
  weight: number;
  evaluation_hint: string;
}
/** The numeric rules behind the ICP. Industry searches start from these and may override them per search. */
export interface IcpCriteria {
  min_revenue_usd_m: number; // revenue must be above this (USD millions)
  min_employees: number;
  country: string; // headquarters country, "US" for the United States
}
export const DEFAULT_CRITERIA: IcpCriteria = { min_revenue_usd_m: 20, min_employees: 50, country: "US" };

export interface IcpRules {
  criteria?: IcpCriteria;
  target_verticals: IcpVertical[];
  target_poc_titles: string[];
  qualification_metrics: IcpMetric[];
  disqualifiers: string[];
  pass_threshold: number;
}

export const DEFAULT_ICP: IcpRules = {
  criteria: DEFAULT_CRITERIA,
  target_verticals: [
    {
      key: "accounting",
      label: "Accounting",
      industry_context_prompt:
        "Accounting and bookkeeping firms (often multi-office or roll-ups): client lists live per office in TaxDome/Karbon/QuickBooks/spreadsheets. Sortment unifies them without migration and runs advisory cross-sell and renewal outreach so off-season isn't dead time.",
    },
    {
      key: "taxation",
      label: "Taxation",
      industry_context_prompt:
        "Tax preparation and tax-advisory firms: clients go quiet after filing season and a second 'advisory' list in a spreadsheet goes stale. Sortment builds the client profile from the data they already have (CCH/TaxDome/email) so advisory and next-season offers reach the right clients without a second list.",
    },
    {
      key: "legal",
      label: "Legal",
      industry_context_prompt:
        "Law firms and legal service providers: leads and past clients sit in Clio/MyCase/intake tools and email. Sortment runs intake follow-up, matter-based lifecycle outreach and client reactivation on the existing data with zero migration, and syncs high-value client profiles to Meta/Google.",
    },
    {
      key: "compliance",
      label: "Compliance",
      industry_context_prompt:
        "Compliance, entity-filing and regulatory services: customers drop off during intake and miss annual-report or registered-agent renewals. Sortment triggers lifecycle follow-ups off the order and filing data they already have, with no migration.",
    },
    {
      key: "other",
      label: "Other",
      industry_context_prompt: "Lifecycle outreach built on the customer data they already have, with zero migration.",
    },
  ],
  target_poc_titles: ["Managing Partner", "Chief Marketing Officer", "VP Marketing", "Director of Marketing", "Head of Growth", "COO", "Operating Partner"],
  qualification_metrics: [
    {
      id: "industry_fit",
      name: "Industry fit (tax / compliance / legal / accounting)",
      description: "Is it a company, agency or startup operating in taxation, compliance, legal or accounting?",
      weight: 30,
      evaluation_hint:
        "Full points for a firm whose core business is taxation, compliance, legal or accounting. About half for a clearly adjacent business (payroll, advisory, entity formation, legal tech services). Zero otherwise.",
    },
    {
      id: "revenue",
      name: "Revenue over $20M",
      description: "More than US$20 million in annual revenue.",
      weight: 30,
      evaluation_hint:
        "Full points if revenue is stated or reliably reported above $20M. If revenue is unknown, you may infer cautiously from headcount (professional services roughly $150k-$250k per employee), say it is an estimate, and award at most 60% of the weight. Zero if confirmed at or below $20M. If nothing supports an estimate, award about 35%.",
    },
    {
      id: "headcount",
      name: "At least 50 employees",
      description: "50 or more employees.",
      weight: 20,
      evaluation_hint: "Full points at 50+ employees. Zero if confirmed under 50. If the headcount is unknown, award about 40% and say so.",
    },
    {
      id: "us_based",
      name: "Based in the USA",
      description: "Headquartered in the United States.",
      weight: 20,
      evaluation_hint: "Full points if headquartered in the US. Zero if headquartered elsewhere. If unknown, award about 50% and say so.",
    },
  ],
  disqualifiers: [
    "Not a taxation, compliance, legal or accounting business",
    "Headquartered outside the United States",
    "Confirmed fewer than 50 employees",
    "Confirmed annual revenue below $20 million",
  ],
  pass_threshold: 70,
};
