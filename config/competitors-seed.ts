// Starter profiles for the Top 10 competitors. These are HYPOTHESES from the analyst brief, not scraped facts:
// they are stored with analysis_source = "starter" and shown as "unverified" until "Re-Scrape" grounds them in
// real pages and review snippets. Case studies and review quotes are intentionally empty here: they are never
// invented, only extracted from scraped evidence.

export const COMPETITOR_CATEGORIES = ["enterprise_martech", "warehouse_native", "vertical_incumbent", "smb_email_crm"] as const;
export type CompetitorCategory = (typeof COMPETITOR_CATEGORIES)[number];
export const CATEGORY_LABELS: Record<string, string> = {
  enterprise_martech: "Enterprise Martech",
  warehouse_native: "Warehouse-Native",
  vertical_incumbent: "Vertical Incumbent",
  smb_email_crm: "SMB Email / CRM",
};

export interface StarterCompetitor {
  name: string;
  domain: string;
  category: CompetitorCategory;
  notes: string; // the analyst brief
  icp: string;
  pricing: string;
  strong: string[];
  weak: string[];
  wedge: string;
  score: number;
  rationale: string;
}

export const STARTER_COMPETITORS: StarterCompetitor[] = [
  {
    name: "Braze", domain: "braze.com", category: "enterprise_martech",
    notes: "High-volume enterprise engagement; high floor, MAU/credit overages, steep engineering setup",
    icp: "High-volume consumer brands and enterprises with engineering support and large mobile/web audiences.",
    pricing: "Enterprise contracts with a high price floor; usage-based on MAU and message credits, so overages are a risk.",
    strong: ["Real-time cross-channel orchestration at very large scale", "Mature mobile and push capabilities", "Deep event-stream data model"],
    weak: ["High contract floor that is hard to justify for a small team", "MAU and credit based pricing creates overage risk", "Setup leans on engineering resources"],
    wedge: "Lifecycle automation a 2-person team can run this week: it works on the spreadsheets and vertical software you already use, with transparent pricing and no engineering project.",
    score: 88, rationale: "Built for engineering-supported, high-volume brands; a lean services team would be priced and staffed out.",
  },
  {
    name: "MoEngage", domain: "moengage.com", category: "enterprise_martech",
    notes: "Multi-channel lifecycle suite; complex UI for small non-tech teams",
    icp: "Digital-first consumer brands running multi-channel lifecycle programs with growth and product teams.",
    pricing: "Quote-based, tiered by volume and channels.",
    strong: ["Broad multi-channel coverage in one suite", "Strong segmentation and journey tooling", "Aimed at app and web engagement"],
    weak: ["Interface complexity is heavy for small non-technical teams", "Assumes event instrumentation that traditional service firms do not have"],
    wedge: "Journeys that start from the customer list you already have, with the AI building the segments and the sequence so nobody on the team needs to learn a new platform.",
    score: 82, rationale: "Powerful but assumes product analytics and a dedicated growth team.",
  },
  {
    name: "HubSpot Marketing Hub Enterprise", domain: "hubspot.com", category: "enterprise_martech",
    notes: "All-in-one CRM/marketing; expensive seat/contact tiers, heavy shelfware for 2-person teams",
    icp: "Mid-market and enterprise teams that want CRM and marketing automation in one platform.",
    pricing: "Seat plus contact-tier pricing; costs climb quickly as the contact list grows.",
    strong: ["All-in-one CRM and marketing in a single system", "Large ecosystem and integrations", "Familiar to many marketers"],
    weak: ["Seat and contact tiers get expensive as lists grow", "Much of the suite goes unused by a 2-person team (shelfware)", "Requires moving customer data into HubSpot"],
    wedge: "Keep the systems you already run: Sortment sits on top of your existing data with zero migration, so there is no second CRM to adopt and no extra seats to pay for.",
    score: 70, rationale: "Usable by small teams but priced and scoped for a bigger one; requires migration into its CRM.",
  },
  {
    name: "Salesforce Marketing Cloud", domain: "salesforce.com", category: "enterprise_martech",
    notes: "Enterprise standard; 6-month implementation, requires certified admins",
    icp: "Large enterprises with dedicated marketing operations and certified administrators or an implementation partner.",
    pricing: "Enterprise licensing plus implementation and admin costs.",
    strong: ["Enterprise standard with deep Salesforce CRM integration", "Extremely configurable", "Large partner ecosystem"],
    weak: ["Implementations commonly run around six months", "Needs certified admins or an agency to operate", "Overbuilt for a 1-4 person team"],
    wedge: "Live in days instead of a six-month implementation: AI agents run the lifecycle campaigns, with no certified admin and no re-platforming.",
    score: 90, rationale: "Needs admins and a long implementation; a very poor fit for a lean team.",
  },
  {
    name: "Hightouch", domain: "hightouch.com", category: "warehouse_native",
    notes: "Reverse ETL / Composable CDP; requires existing Snowflake/BigQuery + SQL analysts, zero native email/ad creative generation",
    icp: "Data-mature companies with a cloud warehouse and analysts who can model audiences in SQL.",
    pricing: "Usage and destination based tiers.",
    strong: ["Strong reverse ETL and composable CDP", "Warehouse as the single source of truth", "Wide set of destination connectors"],
    weak: ["Requires an existing Snowflake or BigQuery warehouse", "Needs SQL analysts to build audiences", "No native email or ad creative generation"],
    wedge: "No warehouse and no analyst required: Sortment builds the customer profile from your spreadsheets and email, writes the messages, and syncs high-value audiences to Meta and Google.",
    score: 80, rationale: "Assumes a warehouse and SQL skills that traditional service enterprises rarely have.",
  },
  {
    name: "GrowthLoop", domain: "growthloop.com", category: "warehouse_native",
    notes: "Warehouse-native audience builder; assumes mature cloud data warehouse, lacks spreadsheet/email CRM rebuild for traditional services",
    icp: "Enterprises with a mature cloud data warehouse who want marketers to build audiences without SQL.",
    pricing: "Quote-based enterprise pricing.",
    strong: ["Marketer-friendly audience building on warehouse data", "Warehouse-native, so data stays in place"],
    weak: ["Assumes a mature cloud data warehouse already exists", "Does not rebuild a CRM from spreadsheets and email for traditional service firms"],
    wedge: "We build the customer database for you from the spreadsheets and inboxes you already have, then run the outreach: no data warehouse project first.",
    score: 82, rationale: "Great once the warehouse exists; the blank space is the firms that do not have one.",
  },
  {
    name: "ServiceTitan Marketing Pro", domain: "servicetitan.com", category: "vertical_incumbent",
    notes: "Built-in trades marketing add-on; expensive ~$1,700/mo tiers, locked inside ServiceTitan ecosystem",
    icp: "Home-service and trades contractors already running ServiceTitan.",
    pricing: "Add-on tiers of roughly $1,700 per month (per the analyst brief; verify on the pricing page).",
    strong: ["Native to the ServiceTitan data and job history", "Built for trades workflows", "No integration work for existing customers"],
    weak: ["Pricing tiers are high for a small team (around $1,700/mo)", "Locked inside the ServiceTitan ecosystem", "Does not help multi-brand groups on mixed systems"],
    wedge: "Works across every brand and system in the group, not just the accounts on one platform, and syncs your highest-value households to Meta and Google to lower acquisition cost.",
    score: 60, rationale: "Solid for single-platform contractors; weak for roll-ups on mixed systems and for ad-audience sync.",
  },
  {
    name: "Levitate", domain: "levitate.ai", category: "smb_email_crm",
    notes: "Relationship email tool for CPA/law firms; ~$10K/yr, basic plain-text check-ins without deep warehouse/ad-audience AI",
    icp: "Accounting, tax and law firms that want personal-feeling relationship check-ins.",
    pricing: "Around $10K per year (per the analyst brief; verify).",
    strong: ["Purpose-built for professional-services relationship email", "Simple to adopt", "Personal plain-text style"],
    weak: ["Basic check-in style messaging", "No deep data unification or ad-audience AI", "Annual price is high for the scope"],
    wedge: "Goes beyond check-in emails: it unifies client data across your tools, finds the advisory and renewal opportunities, and builds the ad audiences from the same profile.",
    score: 55, rationale: "Closest direct fit for the vertical, but narrow in capability.",
  },
  {
    name: "Clio Grow / Lawmatics", domain: "lawmatics.com", category: "vertical_incumbent",
    notes: "Legal intake & CRM; strong intake forms, weak AI segmentation and Meta/Google ad lookalike optimization",
    icp: "Law firms that need client intake, CRM and basic marketing automation.",
    pricing: "Per-seat subscription tiers (verify on the pricing page).",
    strong: ["Strong intake forms and legal workflow", "Tight with legal practice management", "Purpose-built for law firms"],
    weak: ["Limited AI segmentation", "Weak Meta and Google lookalike audience optimization"],
    wedge: "Adds the layer your intake CRM lacks: AI segmentation of existing clients and matters, and high-value audiences synced to Meta and Google, working on top of the system you already use.",
    score: 65, rationale: "Strong at intake, thin on segmentation and ad-audience loops.",
  },
  {
    name: "ActiveCampaign / Mailchimp", domain: "mailchimp.com", category: "smb_email_crm",
    notes: "Entry email automation; forces CSV exports out of Karbon/TaxDome/Clio, creating a second stale list",
    icp: "Small businesses starting with email automation and a simple CRM.",
    pricing: "Contact-based tiers that rise with list size.",
    strong: ["Easy entry point for email automation", "Low initial cost", "Large template and integration library"],
    weak: ["Needs CSV exports from practice and field software, creating a second list that goes stale", "Contact-based pricing grows with the list", "Limited unification of customer data"],
    wedge: "No more exporting a list that is stale by Friday: Sortment reads the data where it already lives and keeps the audience current automatically.",
    score: 62, rationale: "Fine for blasts, but the export-and-upload loop is the exact pain for firms on vertical software.",
  },
];

export interface WhitespaceItem {
  title: string;
  detail: string;
  evidence_competitors: string[];
}
export const STARTER_WHITESPACE = {
  underserved_segments: [
    { title: "1–3 Person Marketing Team Execution Without Admins", detail: "Traditional US service enterprises with a lean team and no marketing-ops or certified admin cannot run enterprise martech or warehouse tools.", evidence_competitors: ["Salesforce Marketing Cloud", "Braze", "MoEngage"] },
    { title: "Multi-brand roll-ups on mixed systems", detail: "PE-backed roll-ups with each acquired brand on a different system are not served by single-platform add-ons.", evidence_competitors: ["ServiceTitan Marketing Pro"] },
  ],
  unmet_product_gaps: [
    { title: "Zero-Warehouse / Messy Spreadsheet Onboarding", detail: "Nobody rebuilds a usable customer database from spreadsheets and inboxes without a warehouse or migration project.", evidence_competitors: ["Hightouch", "GrowthLoop", "HubSpot Marketing Hub Enterprise"] },
    { title: "Agent-run lifecycle campaigns", detail: "Tools give marketers building blocks; few actually execute the campaigns end to end for a tiny team.", evidence_competitors: ["MoEngage", "Levitate"] },
  ],
  pricing_model_gaps: [
    { title: "Transparent AI-Credit Pricing With Rollover", detail: "MAU, seat and credit pricing creates overage anxiety; unused credits and seats go to waste.", evidence_competitors: ["Braze", "HubSpot Marketing Hub Enterprise", "ActiveCampaign / Mailchimp"] },
  ],
  recommended_gtm_wedges: [
    { title: "Closed-Loop CRM-to-Meta/Google Ad CAC Compression", detail: "Sync high-LTV customer profiles to Meta and Google from the existing data, so lower acquisition cost is the headline, not another dashboard.", evidence_competitors: ["Lawmatics", "ServiceTitan Marketing Pro", "Levitate"] },
    { title: "Zero-migration pilot in the vertical's own software", detail: "Lead with 'works on top of Clio/TaxDome/Karbon/ServiceTitan data you already have'.", evidence_competitors: ["ActiveCampaign / Mailchimp"] },
  ],
  summary: "Starter synthesis from the analyst brief. Run the Top 10 analysis to ground it in scraped evidence.",
};

/** Sector tags per starter competitor (keyed by domain). Re-analysis replaces them with tags grounded in the competitor's site. */
export const STARTER_SECTORS: Record<string, string[]> = {
  "braze.com": ["Consumer Tech", "AI Companies", "Retail & E-Commerce", "Media & Fintech"],
  "moengage.com": ["Consumer Tech", "AI Companies", "Fintech", "D2C & E-Commerce"],
  "hubspot.com": ["B2B SaaS", "Mid-Market Services", "Agencies", "Tech Startups"],
  "salesforce.com": ["Fortune 500 Enterprise", "Financial Services", "Healthcare", "Retail"],
  "hightouch.com": ["Data-Mature SaaS", "AI Companies", "B2B Tech", "E-Commerce"],
  "growthloop.com": ["Enterprise Retail", "Media", "Financial Services", "Warehouse-First Tech"],
  "servicetitan.com": ["Home Services", "HVAC & Plumbing", "Electrical & Roofing"],
  "levitate.ai": ["Accounting & CPA Firms", "Law Firms", "Insurance & Financial Advisors"],
  "lawmatics.com": ["Law Firms", "Legal Services", "Solo & Mid-Size Practices"],
  "mailchimp.com": ["SMBs", "Local Services", "E-Commerce", "Creators"],
};
