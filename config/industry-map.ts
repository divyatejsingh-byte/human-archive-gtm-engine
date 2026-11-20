// Industry opportunity model for the Competitor Intel tab.
//
//  competition  = LIVE, computed from the sector tags of the tracked competitors (changes as syncs refresh the tags)
//  fit          = analyst rubric (hypothesis): 4 factors scored 0-5, editable here
//  opportunity  = fit x (1 - competition)   -> high fit AND few competitors = where Sortment can enter
//
// Pure TypeScript with no server imports so the client component can use it directly.

export const FIT_FACTORS = [
  { key: "recurring", label: "Recurring customer volume", hint: "Repeat clients/renewals make lifecycle marketing pay off" },
  { key: "multi", label: "Multi-location / multi-brand", hint: "Offices, branches or acquired brands with separate lists" },
  { key: "lean", label: "Lean marketing team", hint: "1-4 people (or none) running marketing" },
  { key: "frag", label: "Data fragmentation", hint: "Customer data split across vertical software and spreadsheets" },
] as const;

export interface Niche {
  key: string;
  label: string;
  /** Regex source matched (case-insensitive) against competitors' sector tags. */
  match: string;
  /** [recurring, multi, lean, frag], each 0-5. */
  fit: [number, number, number, number];
  /** Systems Sortment would sit on top of (zero migration). */
  stack: string[];
  /** Matching lead vertical keys in the pipeline (for the "Filter Leads" jump). */
  verticalKeys: string[];
  why: string;
}

export const NICHES: Niche[] = [
  // ---- Traditional service beachheads ----
  { key: "accounting", label: "Accounting & Tax (CPA firms)", match: "accounting|cpa|tax|bookkeep", fit: [5, 4, 5, 5], stack: ["TaxDome", "Karbon", "CCH", "QuickBooks", "Excel"], verticalKeys: ["accounting", "taxation"],
    why: "Annual clients and dead off-seasons create a natural advisory cross-sell loop, and roll-ups keep per-office client lists. Only one tracked competitor (Levitate) targets CPAs, with check-in style email." },
  { key: "law", label: "Law Firms & Legal Practices", match: "law firm|legal services|solo & mid|attorney", fit: [4, 3, 5, 4], stack: ["Clio", "MyCase", "Lawmatics", "Excel"], verticalKeys: ["legal"],
    why: "Contested by intake-CRM specialists (Lawmatics) and Levitate, but both are thin on AI segmentation and ad-audience loops; the gap is lifecycle outreach on the existing matter data." },
  { key: "entity", label: "Entity Compliance & Formation", match: "entity|formation|registered agent|compliance", fit: [5, 2, 4, 4], stack: ["Order system", "HubSpot", "Mailchimp", "Excel"], verticalKeys: ["compliance"],
    why: "Annual-report and registered-agent renewals plus abandoned filings are pure lifecycle problems, and no tracked competitor targets this segment." },
  { key: "home", label: "Home Services & Trades (HVAC, plumbing, electrical)", match: "home services|hvac|plumb|electrical|roofing|trades|contractor", fit: [5, 5, 4, 5], stack: ["ServiceTitan", "Housecall Pro", "Jobber", "Mailchimp", "Excel"], verticalKeys: [],
    why: "Maintenance plans and seasonal reactivation across many branches. ServiceTitan Marketing Pro only covers accounts inside ServiceTitan, leaving mixed-system groups and multi-brand platforms open." },
  { key: "pe", label: "PE-Backed Service Roll-ups", match: "roll-?up|pe-backed|aggregator|platform acquisition", fit: [4, 5, 4, 5], stack: ["Per-brand CRMs", "Vertical software", "Spreadsheets"], verticalKeys: [],
    why: "Every acquired brand keeps its own list and tools, and nobody unifies them without a CRM rip-and-replace. No tracked competitor positions here." },
  { key: "medspa", label: "Med-Spa, Salon & Aesthetics", match: "med ?spa|aesthetic|salon|beauty|wellness", fit: [4, 4, 5, 3], stack: ["Mindbody", "Zenoti", "Mailchimp", "Excel"], verticalKeys: [],
    why: "Treatment-cycle rebooking and memberships across clinics, run by one-person marketing teams. Not targeted by any tracked competitor." },
  { key: "hospitality", label: "Hospitality & Restaurants", match: "hospitality|restaurant|hotel|food service", fit: [4, 4, 3, 3], stack: ["Toast", "OpenTable", "Mailchimp"], verticalKeys: [],
    why: "Repeat-guest lifecycle across locations from reservation and POS data; not targeted by any tracked competitor." },
  { key: "insurance", label: "Insurance Agencies & Financial Advisors", match: "insurance|financial advis|wealth|advisor", fit: [5, 3, 5, 4], stack: ["Applied Epic", "AMS360", "Salesforce FSC", "Excel"], verticalKeys: [],
    why: "Policy renewals and annual reviews are recurring by design, and agencies run lean marketing. Levitate touches this segment lightly." },
  { key: "dental", label: "Dental & Private Medical Practices", match: "dental|dentist|orthodon|private practice|physician practice", fit: [5, 3, 4, 3], stack: ["Dentrix", "Eaglesoft", "Practice-management EHR"], verticalKeys: [],
    why: "Recall and reactivation campaigns (hygiene visits, treatment plans) run off practice-management data. No tracked competitor focuses here." },
  { key: "vet", label: "Veterinary & Pet Care", match: "veterin|pet care|animal hospital", fit: [5, 4, 4, 4], stack: ["Cornerstone", "ezyVet", "Mailchimp"], verticalKeys: [],
    why: "Wellness plans, vaccination reminders and multi-clinic consolidators with thin marketing teams. Untouched by the tracked set." },
  { key: "property", label: "Property Management & Real Estate Services", match: "property manage|real estate|realty|brokerage", fit: [4, 4, 4, 4], stack: ["AppFolio", "Buildium", "Follow Up Boss", "Excel"], verticalKeys: [],
    why: "Owner and tenant lifecycles across portfolios and roll-ups, with data in property-management software. No tracked competitor targets it." },
  { key: "auto", label: "Automotive Service & Collision", match: "automotive|auto repair|collision|dealership|car wash", fit: [5, 4, 4, 4], stack: ["Shop-Ware", "Tekmetric", "Mitchell", "Excel"], verticalKeys: [],
    why: "Service reminders and multi-shop consolidators (often PE-backed) with fragmented shop software. Not targeted by the tracked set." },
  { key: "fitness", label: "Franchise Fitness & Wellness Studios", match: "fitness|gym|studio|franchise", fit: [4, 5, 3, 3], stack: ["Mindbody", "ClubReady", "Mailchimp"], verticalKeys: [],
    why: "Membership churn and win-back across franchise locations. No tracked competitor focuses on it." },

  // ---- Where the tracked competitors already concentrate (for contrast) ----
  { key: "consumer", label: "Consumer Tech & AI Companies", match: "consumer|ai compan|mobile|gaming", fit: [3, 1, 1, 2], stack: ["Segment", "Warehouse", "Mixpanel"], verticalKeys: [],
    why: "Large engineering-supported teams on modern data stacks. Heavily served by enterprise engagement and warehouse-native tools; not Sortment's buyer." },
  { key: "ecom", label: "Retail & E-Commerce", match: "retail|e-?commerce|d2c|creator", fit: [3, 3, 2, 2], stack: ["Shopify", "Klaviyo", "Warehouse"], verticalKeys: [],
    why: "Crowded with enterprise martech, warehouse-native tools and SMB email platforms." },
  { key: "saas", label: "B2B SaaS & Agencies", match: "b2b|saas|tech startup|agenc", fit: [2, 1, 2, 1], stack: ["HubSpot", "Salesforce", "Warehouse"], verticalKeys: [],
    why: "Marketing-ops mature buyers with all-in-one CRM suites and data tools." },
  { key: "enterprise", label: "Fortune 500, Financial Services & Media", match: "fortune|enterprise|financial services|healthcare|media|fintech", fit: [2, 3, 1, 2], stack: ["Salesforce", "Adobe", "Warehouse"], verticalKeys: [],
    why: "Enterprise suites own this with certified admins and long implementations. Not a lean-team market." },
];

export interface CompetitorLite {
  name: string;
  category: string;
  sectorsServed: string[];
}
export interface NicheResult extends Niche {
  fitScore: number; // 0-100
  competition: number; // 0-100
  opportunity: number; // 0-100
  tier: "open" | "contested" | "crowded";
  present: { name: string; tag: string; primary: boolean }[];
  rank: number;
}

/** A competitor counts once per niche; its first two tags are "primary focus" (weight 1), later tags are side coverage (0.6). */
const SATURATION = 4; // weighted competitors at which a niche is considered fully crowded

export const tierOf = (opp: number): NicheResult["tier"] => (opp >= 65 ? "open" : opp >= 40 ? "contested" : "crowded");

export function computeMap(competitors: CompetitorLite[]): NicheResult[] {
  const out = NICHES.map((n) => {
    const re = new RegExp(n.match, "i");
    const present: NicheResult["present"] = [];
    let weighted = 0;
    for (const c of competitors) {
      const idx = c.sectorsServed.findIndex((t) => re.test(t));
      if (idx === -1) continue;
      const primary = idx <= 1;
      weighted += primary ? 1 : 0.6;
      present.push({ name: c.name, tag: c.sectorsServed[idx], primary });
    }
    const competition = Math.min(100, Math.round((weighted / SATURATION) * 100));
    const fitScore = Math.round((n.fit.reduce((a, b) => a + b, 0) / 20) * 100);
    const opportunity = Math.round(fitScore * (1 - competition / 100));
    return { ...n, fitScore, competition, opportunity, tier: tierOf(opportunity), present, rank: 0 };
  });
  out.sort((a, b) => b.opportunity - a.opportunity || b.fitScore - a.fitScore);
  out.forEach((n, i) => (n.rank = i + 1));
  return out;
}
