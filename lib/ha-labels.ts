import type {
  ConfidenceLevel,
  ContactVerifyStatus,
  EvidenceVerificationClass,
  LeadRecord,
  PipelineStage,
  ReadinessClass,
} from "./ha-types";

/**
 * Pure human-language display formatters for Human Archive's interface.
 * Underlying database/API/CSV values stay untouched so exports and tests never break.
 */

export function formatReadinessLabel(rc: ReadinessClass): string {
  switch (rc) {
    case "READY NOW":
      return "Ready to contact";
    case "HIGH POTENTIAL – NEEDS CONVERSATION":
      return "Worth a quick call";
    case "LONG APPROVAL CYCLE":
      return "Takes longer to approve";
    case "LOW PRIORITY":
      return "Lower priority";
    case "DISQUALIFIED":
      return "Not a fit";
  }
}

export function formatConfidenceLabel(level: ConfidenceLevel): string {
  switch (level) {
    case "High":
      return "Good information";
    case "Medium":
      return "Some details to check";
    case "Low":
      return "Needs checking";
  }
}

export function formatContactStatusLabel(status: ContactVerifyStatus): string {
  switch (status) {
    case "Verified":
      return "Confirmed";
    case "Partially verified":
      return "Partly confirmed";
    case "Unverified":
      return "Contact not yet confirmed";
    case "Not found":
      return "No contact found yet";
  }
}

export function formatEvidenceStatusLabel(vStatus?: EvidenceVerificationClass, legacy?: "verified" | "estimated" | "unverified"): string {
  if (vStatus === "Human-confirmed") return "Confirmed by your team";
  if (vStatus === "Directly verified") return "Confirmed from source";
  if (vStatus === "Supported by source") return "Supported by listing";
  if (vStatus === "AI-estimated") return "Rough estimate";
  if (vStatus === "Unverified") return "Not yet confirmed";
  if (legacy === "verified") return "Confirmed";
  if (legacy === "estimated") return "Estimate";
  return "Not confirmed";
}

export function formatCriterionLabel(id: "taskRichness" | "siteScale" | "decisionSpeed" | "contactVerif"): string {
  switch (id) {
    case "taskRichness":
      return "Type of work";
    case "siteScale":
      return "Number of workers";
    case "decisionSpeed":
      return "How fast they can approve";
    case "contactVerif":
      return "Contact details found";
  }
}

export function formatPipelineStageLabel(stage: PipelineStage): string {
  switch (stage) {
    case "discovered":
      return "Found";
    case "qualified":
      return "Looks promising";
    case "verified":
      return "Info checked";
    case "outreach_ready":
      return "Ready to contact";
    case "contacted":
      return "Contacted";
    case "replied":
      return "Replied";
    case "interested":
      return "Interested";
    case "meeting":
      return "Call booked";
    case "deployment_opportunity":
      return "Recording opportunity";
    case "disqualified":
      return "Do not contact";
  }
}

export type HumanFollowUpStatus =
  | "Follow up today"
  | "Follow up tomorrow"
  | "Waiting for a reply"
  | "Replied"
  | "No response"
  | "Do not contact"
  | "Ready to send";

export function formatFollowUpStatus(lead: LeadRecord): HumanFollowUpStatus {
  if (lead.humanDisqualified || lead.readinessClass === "DISQUALIFIED" || lead.pipelineStage === "disqualified" || lead.cadenceStatus === "stopped" || lead.cadenceStatus === "paused") {
    return "Do not contact";
  }
  if (lead.cadenceStatus === "replied" || lead.repliedAt) {
    return "Replied";
  }
  if (lead.cadenceStatus === "completed" || lead.cadenceStep >= 3) {
    return "No response";
  }
  if (lead.cadenceStatus === "active") {
    if (lead.nextFollowUpAt) {
      const diffHours = (new Date(lead.nextFollowUpAt).getTime() - Date.now()) / 3600000;
      if (diffHours <= 12) return "Follow up today";
      if (diffHours <= 36) return "Follow up tomorrow";
    }
    return "Waiting for a reply";
  }
  return "Ready to send";
}

export function companyInitials(name: string): string {
  const words = name
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0 && !["and", "the", "of", "for"].includes(w.toLowerCase()));
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return "HA";
}

export function domainFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}
