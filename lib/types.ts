export type Verification = "valid" | "accept_all" | "invalid" | "unknown";

/** Statuses that must NEVER reach "Approve & Send" (quarantined). */
export const QUARANTINED: string[] = ["invalid", "unknown"];
export const isQuarantined = (s?: string | null) => !s || QUARANTINED.includes(s);

/** Neutral company facts (stage 1): independent of any ICP rule. */
export interface Facts {
  company_name: string;
  domain: string;
  vertical: string;
  estimated_locations: number;
  estimated_headcount: string;
  /** Firmographics used by the ICP (0 / "unknown" when not found). */
  hq_country: string; // "US", another country, or "unknown"
  employee_count: number;
  annual_revenue_usd_millions: number;
  revenue_basis: "stated" | "estimated" | "unknown";
  /** Highlight only: never an elimination criterion. */
  has_data_warehouse: "yes" | "not_detected";
  data_warehouse_evidence: string;
  marketing_team_signals: string;
  detected_tools: string[];
  recent_news_summary: string;
  pain_signals: string[];
  leadership: { name: string; title: string }[];
  /** Values filled from Google Search grounding (not stated on the website): the quote and the pages that back each one. */
  grounding?: Partial<Record<"employee_count" | "revenue" | "hq_country", { quote: string; sources: { title: string; uri: string }[] }>>;
}

export interface MetricResult {
  id: string;
  name: string;
  points: number;
  max: number;
  reason: string;
}
export interface Qualification {
  icp_score: number;
  shortlist_status: "shortlisted" | "rejected";
  qualification_rationale: string;
  score_breakdown: { metrics: MetricResult[]; disqualifiers: { rule: string; reason: string }[]; threshold: number };
}

export interface DraftOut {
  subject_line: string;
  email_body: string;
  industry_angle_used: string;
  client_hook_used: string;
  evidence_urls: string[];
}
