import { NO_BACKUP_TEXT, priorityFromScore, type FirstChannel } from "@/config/human-archive";
import { getIndustryProfile } from "@/config/industries";
import { computeDeploymentEconomics, parseSiteCount } from "./ha-economics";
import {
  buildValueProposition,
  computeDeploymentReadiness,
  computeEvidenceConfidence,
  derivePipelineStage,
  type IntelligenceInput,
} from "./ha-intelligence";
import type { BusinessStructure, ContactVerifyStatus, LeadRecord, RejectedLeadRecord } from "./ha-types";

interface HealthcareSeed {
  companyName: string;
  website: string;
  businessType: string;
  sitesSummary: string;
  approxWorkers: string;
  handsOnWork: string;
  whyThisCompany: string;
  primaryName: string | null;
  primaryTitle: string | null;
  primaryEmail: string | null;
  primaryLinkedin: string | null;
  backupName: string | null;
  backupTitle: string | null;
  backupLinkedin: string | null;
  phone: string | null;
  reviewCount: number;
  rating: number;
  source: string;
  firstChannel: FirstChannel;
  taskRichness: number;
  siteScale: number;
  decisionSpeed: number;
  contactVerif: number;
}

const HEALTHCARE_5: HealthcareSeed[] = [
  {
    companyName: "DentCare Prosthetics Lab — Okhla Hub",
    website: "https://www.dentcarelab.com",
    businessType: "CAD/CAM dental crown & prosthetic fabrication lab",
    sitesSummary: "Delhi NCR (2 production labs: Okhla Phase II & Gurgaon)",
    approxWorkers: "~26 dental technicians (2 back-office fabrication labs × ~13 ceramic/CAD techs, zero patient contact)",
    handsOnWork: "Zirconia crown hand-contouring, porcelain layering with fine brushes, dental model trimming & articulator mounting",
    whyThisCompany: "Pure back-office prosthetic bench work with zero patient presence — ideal for fine-motor healthcare recording once leadership approves.",
    primaryName: "John Kuriakose",
    primaryTitle: "Managing Director",
    primaryEmail: "info@dentcarelab.com",
    primaryLinkedin: "https://www.linkedin.com/in/john-kuriakose-dentcare",
    backupName: "North India Lab Operations Head",
    backupTitle: "Regional Lab Manager",
    backupLinkedin: "https://www.linkedin.com/company/dentcare-dental-lab",
    phone: "+91-11-4109-8820",
    reviewCount: 410,
    rating: 4.6,
    source: "https://www.dentcarelab.com (verified via Serper + Maps)",
    firstChannel: "Email",
    taskRichness: 34,
    siteScale: 26,
    decisionSpeed: 12,
    contactVerif: 14,
  },
  {
    companyName: "Lenskart / VisionRX Optical Edging Lab — Manesar",
    website: "https://www.visionrx.in",
    businessType: "Prescription optical lens grinding, edging & frame assembly lab",
    sitesSummary: "Delhi NCR (1 central optical Rx lab in Gurgaon / Manesar)",
    approxWorkers: "~35 optical lab technicians (back-office glazing, tinting & rimless drilling benches)",
    handsOnWork: "Precision lens blocking, CNC bevel edging inspection, rimless micro-drilling, frame temple ultrasonic assembly",
    whyThisCompany: "High-density optical fabrication benches with zero patient interactions; requires corporate QA & privacy sign-off.",
    primaryName: "Gurgaon Lab Operations Head",
    primaryTitle: "Head of Optical Lab Operations",
    primaryEmail: null,
    primaryLinkedin: "https://www.linkedin.com/company/visionrx-lab",
    backupName: null,
    backupTitle: null,
    backupLinkedin: null,
    phone: "+91-124-488-7100",
    reviewCount: 320,
    rating: 4.4,
    source: "https://www.visionrx.in (verified via Serper)",
    firstChannel: "LinkedIn",
    taskRichness: 32,
    siteScale: 27,
    decisionSpeed: 10,
    contactVerif: 9,
  },
  {
    companyName: "Capital Dental Ceramic & Orthodontic Lab — South Delhi",
    website: "https://www.capitaldentallab.in",
    businessType: "Independent dental prosthetic & aligner fabrication workshop",
    sitesSummary: "Delhi NCR (1 lab in Lajpat Nagar / East of Kailash)",
    approxWorkers: "~12 dental technicians (1 owner-operated lab, estimated from 195 Google Maps reviews)",
    handsOnWork: "Plaster cast pouring & trimming, wax-up sculpting, orthodontic wire bending with pliers, resin polishing",
    whyThisCompany: "Founder-led independent dental lab with rich two-handed sculpting/wire-bending and fast single-owner approval.",
    primaryName: "Dr. Amitabh Verma",
    primaryTitle: "Founder & Lab Director",
    primaryEmail: "amitabh@capitaldentallab.in",
    primaryLinkedin: "https://www.linkedin.com/in/amitabh-verma-dental-lab",
    backupName: null,
    backupTitle: null,
    backupLinkedin: null,
    phone: "+91-98114-29011",
    reviewCount: 195,
    rating: 4.7,
    source: "https://www.google.com/maps/search/?api=1&query=dental+ceramic+lab+South+Delhi",
    firstChannel: "Email",
    taskRichness: 33,
    siteScale: 18,
    decisionSpeed: 17,
    contactVerif: 13,
  },
  {
    companyName: "NCR Orthotics & Prosthetics Fabrication Centre",
    website: "https://www.ncrprosthetics.in",
    businessType: "Custom artificial limb & orthopedic brace workshop",
    sitesSummary: "Delhi NCR (1 workshop in Noida Sector 10)",
    approxWorkers: "~10 prosthetic technicians (1 fabrication shop with lamination & alignment benches)",
    handsOnWork: "Carbon-fiber socket vacuum lamination, plaster limb cast shaping, titanium pylon torque alignment, strap riveting",
    whyThisCompany: "Unique mechanical & composite fabrication workflow; requires strict consent and separation from patient fitting rooms.",
    primaryName: "Rajeshwar Nair",
    primaryTitle: "Chief Prosthetist & Founder",
    primaryEmail: null,
    primaryLinkedin: "https://www.linkedin.com/in/rajeshwar-nair-prosthetics",
    backupName: null,
    backupTitle: null,
    backupLinkedin: null,
    phone: "+91-98180-65322",
    reviewCount: 145,
    rating: 4.8,
    source: "https://www.google.com/maps/search/?api=1&query=prosthetics+orthotics+fabrication+workshop+Noida",
    firstChannel: "LinkedIn",
    taskRichness: 33,
    siteScale: 16,
    decisionSpeed: 16,
    contactVerif: 10,
  },
  {
    companyName: "SRL / Regional NABL Pathology Sample-Prep Hub — Gurgaon",
    website: "https://www.google.com/maps/search/?api=1&query=NABL+pathology+processing+lab+Gurgaon",
    businessType: "Back-office diagnostic sample processing & slide-prep lab",
    sitesSummary: "Delhi NCR (1 central processing facility in Gurgaon)",
    approxWorkers: "~22 lab technicians (centrifuge, pipetting & slide-staining benches)",
    handsOnWork: "Micropipetting reagents, slide staining & coverslipping, centrifuge tube balancing, microscope tray loading",
    whyThisCompany: "High-precision laboratory pipetting & sample handling, but strict bio-safety + de-identified barcoding compliance must be cleared first.",
    primaryName: null,
    primaryTitle: null,
    primaryEmail: null,
    primaryLinkedin: null,
    backupName: null,
    backupTitle: null,
    backupLinkedin: null,
    phone: "+91-124-409-2211",
    reviewCount: 280,
    rating: 4.3,
    source: "https://www.google.com/maps/search/?api=1&query=NABL+pathology+processing+lab+Gurgaon",
    firstChannel: "Phone",
    taskRichness: 29,
    siteScale: 21,
    decisionSpeed: 9,
    contactVerif: 5,
  },
];

/**
 * Secondary industry validation dataset:
 * 5-business Healthcare and Pharmacy batch in Delhi NCR with explicit patient-privacy & consent flags.
 */
export function buildDemoHealthcare5Leads(): LeadRecord[] {
  const now = new Date("2026-12-02T09:00:00.000Z").toISOString();
  const profile = getIndustryProfile("Healthcare and Pharmacy");

  const scored = HEALTHCARE_5.map((r) => ({
    r,
    totalScore: r.taskRichness + r.siteScale + r.decisionSpeed + r.contactVerif,
  })).sort((a, b) => b.totalScore - a.totalScore);

  return scored.map(({ r, totalScore }, idx) => {
    const rank = idx + 1;
    const websiteIsMaps = r.website.includes("google.com/maps");
    const website = websiteIsMaps ? null : r.website;
    const mapsUrl = websiteIsMaps ? r.website : null;
    const branchCount = parseSiteCount(r.sitesSummary);
    const businessStructure: BusinessStructure =
      r.decisionSpeed <= 10 ? "enterprise_chain" : branchCount >= 2 ? "regional_chain" : "independent";

    const primaryVerifyStatus: ContactVerifyStatus =
      r.primaryName && r.primaryEmail
        ? "Verified"
        : r.primaryName && r.primaryLinkedin
          ? "Partially verified"
          : r.phone
            ? "Unverified"
            : "Not found";

    const personToContact = r.primaryName
      ? `${r.primaryName} — ${r.primaryTitle || "Lab Lead"} (${[r.primaryEmail, r.primaryLinkedin].filter(Boolean).join(" | ")})`
      : `Lab Director / Operations — Phone: ${r.phone || "Verify on Maps"} (no public LinkedIn/email verified)`;
    const backupContact = r.backupName
      ? `${r.backupName} — ${r.backupTitle || "Manager"} (${r.backupLinkedin || ""})`
      : NO_BACKUP_TEXT;

    const econ = computeDeploymentEconomics(r.approxWorkers);
    const intelInput: IntelligenceInput = {
      companyName: r.companyName,
      industry: "Healthcare and Pharmacy",
      businessType: r.businessType,
      city: "Delhi NCR",
      website,
      mapsUrl,
      address: r.sitesSummary,
      phone: r.phone,
      rating: r.rating,
      reviewCount: r.reviewCount,
      siteSignals: `${r.reviewCount} Google Maps reviews (${r.rating}★)`,
      source: r.source,
      verifiedBranches: branchCount,
      estimatedBranches: branchCount,
      businessStructure,
      centralizedManagement: businessStructure !== "independent",
      multiSitePotential: branchCount >= 2,
      approxWorkers: r.approxWorkers,
      handsOnWork: r.handsOnWork,
      scoreTaskRichness: r.taskRichness,
      scoreSiteScale: r.siteScale,
      scoreDecisionSpeed: r.decisionSpeed,
      scoreContactVerif: r.contactVerif,
      primaryName: r.primaryName,
      primaryTitle: r.primaryTitle,
      primaryEmail: r.primaryEmail,
      primaryLinkedin: r.primaryLinkedin,
      primaryVerifyStatus,
      backupName: r.backupName,
    };

    const conf = computeEvidenceConfidence(intelInput);
    const readiness = computeDeploymentReadiness(intelInput);
    const valueProp = buildValueProposition(intelInput);

    const firstTask = r.handsOnWork.split(",")[0]?.trim().toLowerCase() || "back-office lab work";
    const subject = `${r.companyName} (Delhi NCR) — non-patient lab bench recording pilot`;
    const body = [
      r.primaryName ? `Hi ${r.primaryName.split(/\s+/)[0]},` : `Hi ${r.companyName} team,`,
      `I came across ${r.companyName}'s ${firstTask} work in Delhi NCR.`,
      `At Human Archive (YC W26), we compensate labs for eligible recording hours while technicians wear lightweight cap cameras on strictly non-patient back-office benches.`,
      `No patient data or clinical rooms are ever filmed, and our coordinator handles all equipment with zero disruption.`,
      `Open to a quick 5-minute call this week to review consent guidelines and pilot fit?`,
      `— Human Archive Partnerships`,
    ].join("\n");

    const pipelineStage = derivePipelineStage({
      humanDisqualified: false,
      readinessClass: readiness.readinessClass,
      totalScore,
      humanConfirmedBusiness: false,
      humanConfirmedContact: false,
      primaryVerifyStatus,
      emailSentAt: null,
      linkedinDmSentAt: null,
      repliedAt: null,
      replyIntent: null,
      pipelineStage: "discovered",
    });

    return {
      id: `demo-health-${String(rank).padStart(2, "0")}`,
      runId: "demo-run-healthcare-5",
      dedupeKey: `demo:health:${rank}`,
      rank,

      companyName: r.companyName,
      website,
      mapsUrl,
      companyWebsiteDisplay: `${r.companyName} — ${r.website}`,
      businessType: r.businessType,
      industry: "Healthcare and Pharmacy",
      city: "Delhi NCR",
      cityAndSites: r.sitesSummary,
      siteSignals: `${r.reviewCount} Google Maps reviews (${r.rating}★)`,
      reviewCount: r.reviewCount,
      rating: r.rating,
      phone: r.phone,
      address: r.sitesSummary,

      verifiedBranches: branchCount,
      estimatedBranches: branchCount,
      businessStructure,
      centralizedManagement: businessStructure !== "independent",
      multiSitePotential: branchCount >= 2,

      approxWorkers: r.approxWorkers,
      estimatedRecordingHours: econ.estimatedRecordingHours,
      estimatedSitePayoutINR: econ.estimatedSitePayoutINR,
      handsOnWork: r.handsOnWork,
      whyThisCompany: r.whyThisCompany,

      totalScore,
      scoreTaskRichness: r.taskRichness,
      scoreSiteScale: r.siteScale,
      scoreDecisionSpeed: r.decisionSpeed,
      scoreContactVerif: r.contactVerif,
      scoreBreakdown: {
        total: totalScore,
        criteria: [
          { id: "taskRichness", label: "Hands-On Task Richness", points: r.taskRichness, max: 35, reason: `Back-office tasks: ${r.handsOnWork}.` },
          { id: "siteScale", label: "Site Scale & Worker Density", points: r.siteScale, max: 30, reason: r.approxWorkers },
          { id: "decisionSpeed", label: "Decision Speed", points: r.decisionSpeed, max: 20, reason: "Healthcare privacy/consent review factored into approval speed." },
          { id: "contactVerif", label: "Contact Verifiability", points: r.contactVerif, max: 15, reason: `Contact status: ${primaryVerifyStatus}.` },
        ],
      },

      confidenceScore: conf.score,
      confidenceLevel: conf.level,
      confidenceBreakdown: conf.breakdown,

      readinessScore: readiness.score,
      readinessClass: readiness.readinessClass,
      readinessReason: readiness.reason,

      valueProp,
      evidenceItems: conf.evidenceItems,
      privacyFlags: profile.privacyAndComplianceFlags,

      personToContact,
      primaryName: r.primaryName,
      primaryTitle: r.primaryTitle,
      primaryEmail: r.primaryEmail,
      primaryEmailStatus: r.primaryEmail ? "valid" : null,
      primaryLinkedin: r.primaryLinkedin,
      primaryVerifyStatus,
      primaryAuthorityEvidence: r.primaryName ? "Identified via LinkedIn / lab listing — confirm consent authority" : null,
      primarySource: r.primaryEmail ? "Official Lab Listing + LinkedIn" : r.primaryLinkedin ? "LinkedIn" : "Google Maps Phone",

      backupContact,
      backupName: r.backupName,
      backupTitle: r.backupTitle,
      backupEmail: null,
      backupLinkedin: r.backupLinkedin,
      backupVerifyStatus: r.backupName ? "Partially verified" : "Not found",
      backupSource: r.backupLinkedin ? "LinkedIn" : null,

      source: r.source,
      firstChannel: r.firstChannel,
      outreachSubject: subject,
      openingOutreach: body,
      priority: priorityFromScore(totalScore),

      checkedByYou: false,
      editedByHand: "No",
      pipelineStage,
      humanConfirmedBusiness: false,
      humanConfirmedContact: false,
      humanDisqualified: false,
      inPriorityList: false,
      humanNotes: "Privacy flag: confirm non-patient back-office bench scope before deployment.",
      originalSnapshot: {
        companyName: r.companyName,
        approxWorkers: r.approxWorkers,
        handsOnWork: r.handsOnWork,
        personToContact,
        totalScore,
        confidenceScore: conf.score,
        readinessClass: readiness.readinessClass,
      },
      auditLogs: [],

      cadenceStatus: "ready",
      cadenceStep: 0,
      nextFollowUpAt: null,
      emailSentAt: null,
      emailSendMode: null,
      emailResendId: null,
      emailRecipientActual: null,
      linkedinDmSentAt: null,
      linkedinDmMode: null,
      linkedinDmTarget: null,
      linkedinDmLog: null,
      followUp1SentAt: null,
      followUp2SentAt: null,
      repliedAt: null,
      replyIntent: null,
      replyOption: null,
      replyDraftSuggested: null,
      outreachLogs: [],

      createdAt: now,
      updatedAt: now,
    };
  });
}

export function buildDemoHealthcareRejectedLeads(): RejectedLeadRecord[] {
  return [
    {
      id: "demo-health-rej-1",
      companyName: "South Ex Retail Chemist & Medical Store",
      website: null,
      mapsUrl: "https://www.google.com/maps/search/?api=1&query=Medical+Store+South+Extension+Delhi",
      city: "Delhi NCR",
      businessType: "Retail pharmacy counter",
      sourceUrl: "https://www.google.com/maps/search/?api=1&query=Medical+Store+South+Extension+Delhi",
      rejectionReason: "Retail chemist counter — dispensing only, no lab/prep bench",
      stage: "discovery",
    },
    {
      id: "demo-health-rej-2",
      companyName: "Dwarka OPD Consultation Clinic",
      website: null,
      mapsUrl: "https://www.google.com/maps/search/?api=1&query=OPD+clinic+Dwarka+Delhi",
      city: "Delhi NCR",
      businessType: "Patient consultation clinic",
      sourceUrl: "https://www.google.com/maps/search/?api=1&query=OPD+clinic+Dwarka+Delhi",
      rejectionReason: "Patient-facing clinical consultations — excluded under privacy policy",
      stage: "scoring",
      score: 22,
    },
  ];
}
