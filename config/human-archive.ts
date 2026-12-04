import { getIndustryProfile } from "./industries";

export const BRIEF_INDUSTRIES = [
  "Healthcare and Pharmacy",
  "Repair and Servicing",
  "Scientific Labs",
  "Deep Tech",
  "Industrial Manufacturing",
  "Construction and Hardware",
  "Energy and Utilities",
] as const;

export type BriefIndustry = (typeof BRIEF_INDUSTRIES)[number];

export const DEFAULT_CITIES = ["Delhi NCR", "Hyderabad"];

export const TARGET_COUNT_OPTIONS = [
  { value: 5, label: "Quick Live Demo (5 Leads)", hint: "Fast live API test (~20s)" },
  { value: 15, label: "Focused Sprint (15 Leads)", hint: "Balanced API spend" },
  { value: 25, label: "Half Batch (25 Leads)", hint: "Mid-sized territory list" },
  { value: 50, label: "Full Target List (50 Leads)", hint: "Complete 1–50 ranked sheet" },
] as const;

/** Exact 15 columns in exact required order for UI table & Google Sheets CSV export */
export const EXACT_15_COLUMNS = [
  "Rank",
  "Company name + website",
  "Type of business",
  "City and number of sites",
  "Approx. number of hands-on workers",
  "Hands-on work we could record",
  "Why this company",
  "Person to contact",
  "Backup contact",
  "Source",
  "First channel",
  "Opening email / DM",
  "Priority",
  "Checked by you",
  "Edited by hand",
] as const;

export const FIRST_CHANNELS = ["Email", "LinkedIn", "Phone", "WhatsApp", "Walk-in", "Referral"] as const;
export type FirstChannel = (typeof FIRST_CHANNELS)[number];

export const PRIORITIES = ["High", "Medium", "Low"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const ICP_WEIGHTS = {
  taskRichness: {
    id: "taskRichness",
    label: "Hands-On Task Richness",
    max: 35,
    description:
      "Skilled physical tasks using hands and tools (e.g., micro-soldering, motherboard/screen repair, lab sample prep, mechanical servicing). Penalizes pure desk work, retail counters, or simple picking/packing.",
  },
  siteScale: {
    id: "siteScale",
    label: "Site Scale & Worker Density",
    max: 30,
    description:
      "Multi-branch chains or high-volume workshops with enough active hands-on workers to justify a 1–2 day paid egocentric video deployment.",
  },
  decisionSpeed: {
    id: "decisionSpeed",
    label: "Decision Speed",
    max: 20,
    description:
      "Founder-led, owner-operated, or regional chains where one person can approve a 1–2 day pilot this week. Penalizes slow bureaucratic conglomerates.",
  },
  contactVerif: {
    id: "contactVerif",
    label: "Contact Verifiability",
    max: 15,
    description:
      "Verified real decision-maker found on LinkedIn or official company website / ZeroBounce (zero fabricated names).",
  },
} as const;

export const DEFAULT_ECONOMICS_ASSUMPTIONS = {
  assumedHoursPerDay: 5.5,
  assumedDeploymentDays: 1.5,
  eligibleWorkerRatio: 0.85,
  illustrativePayoutPerHourINR: 350,
} as const;

export const DEFAULT_APP_SETTINGS = {
  defaultIndustry: "Repair and Servicing",
  defaultCities: "Delhi NCR, Hyderabad",
  defaultTargetCount: 50,
  minWorkerThreshold: 3,
  weightTaskRichness: 35,
  weightSiteScale: 30,
  weightDecisionSpeed: 20,
  weightContactVerif: 15,
  confidenceHighMin: 75,
  confidenceMediumMin: 45,
  assumedHoursPerDay: 5.5,
  assumedDeploymentDays: 1.5,
  eligibleWorkerRatio: 0.85,
  illustrativePayoutPerHourINR: 350,
  followUpDay1: 3,
  followUpDay2: 6,
  dailyEmailCap: 25,
  dailyDmCap: 15,
  safeDemoModeUi: true,
} as const;

export const NO_BACKUP_TEXT = "None verified — use branch manager / reception phone";

export const DEFAULT_DEMO_RECIPIENT_EMAIL = "divyatej_singh@pg27.mesaschool.co";

export function isSafeDemoMode(): boolean {
  return process.env.SAFE_DEMO_MODE !== "false";
}

export function getDemoRecipientEmail(): string {
  return (process.env.DEMO_RECIPIENT_EMAIL || DEFAULT_DEMO_RECIPIENT_EMAIL).trim();
}

export function getDemoLinkedinUrl(): string {
  return (process.env.DEMO_LINKEDIN_URL || "").trim();
}

export function getDemoWhatsappNumber(): string {
  return (process.env.DEMO_WHATSAPP_NUMBER || "").replace(/[^0-9]/g, "");
}

export function priorityFromScore(score: number): Priority {
  if (score >= 75) return "High";
  if (score >= 50) return "Medium";
  return "Low";
}

export function buildDiscoveryQueries(industry: string, city: string, subIndustry?: string): string[] {
  return getIndustryProfile(industry).buildQueries(city, subIndustry);
}
