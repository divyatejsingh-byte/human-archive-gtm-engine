import { resolveMx } from "node:dns/promises";
import { NO_BACKUP_TEXT } from "@/config/human-archive";
import { getIndustryProfile } from "@/config/industries";
import { extractRootDomain } from "./ha-discover";
import type { BusinessStructure, ContactVerifyStatus } from "./ha-types";
import {
  discoverPublicEmails,
  hunterDomainSearch,
  hunterEmailFinder,
  hunterMode,
  type NativeEmailHit,
} from "./hunter";
import { hasSerper, serperSearch } from "./serper";

export const EXCLUDED_PATTERN_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.co.in",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "icloud.com",
  "rediffmail.com",
  "protonmail.com",
  "justdial.com",
  "indiamart.com",
  "google.com",
  "sulekha.com",
  "facebook.com",
  "instagram.com",
  "linkedin.com",
  "youtube.com",
  "twitter.com",
  "x.com",
  "whatsapp.com",
  "urbancompany.com",
  "practo.com",
]);

export function isEligibleCustomDomainForMx(domain: string | null | undefined): boolean {
  if (!domain) return false;
  const host = domain.trim().replace(/^www\./i, "").toLowerCase();
  if (!host || !host.includes(".")) return false;
  if (EXCLUDED_PATTERN_DOMAINS.has(host)) return false;
  for (const blocked of EXCLUDED_PATTERN_DOMAINS) {
    if (host.endsWith(`.${blocked}`)) return false;
  }
  return true;
}

export async function verifyDomainHasMx(
  domain: string,
  resolver: (d: string) => Promise<{ exchange: string; priority: number }[]> = resolveMx,
): Promise<boolean> {
  if (!isEligibleCustomDomainForMx(domain)) return false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const records = await Promise.race([
      resolver(domain),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("DNS MX timeout")), 3000);
      }),
    ]);
    return Array.isArray(records) && records.some((r) => !!r?.exchange && r.exchange.trim() !== ".");
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function extractFirstNameSlug(fullName: string): string | null {
  const tokens = fullName
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-zA-Z]/g, "").toLowerCase())
    .filter(Boolean);
  const honorifics = new Set(["dr", "mr", "ms", "mrs", "er", "prof", "ca"]);
  const meaningful = tokens.filter((t, idx) => !(idx === 0 && honorifics.has(t)));
  const first = meaningful[0] || tokens[0] || "";
  return first.length >= 2 ? first : null;
}

export interface EnrichedContact {
  name: string;
  title: string | null;
  email: string | null;
  emailStatus: string | null;
  emailSourceUrl?: string | null;
  emailSourceNote?: string | null;
  linkedin: string | null;
  source:
    | "linkedin"
    | "website"
    | "serper"
    | "mx_pattern"
    | "hunter"
    | "linkedin+website"
    | "linkedin+serper"
    | "linkedin+mx_pattern"
    | "linkedin+hunter";
  verifyStatus: ContactVerifyStatus;
  authorityEvidence: string;
}

export interface DualContactResult {
  personToContact: string;
  primary: EnrichedContact | null;
  primaryVerifyStatus: ContactVerifyStatus;
  primaryAuthorityEvidence: string | null;
  primarySource: string | null;
  backupContact: string;
  backup: EnrichedContact | null;
  backupVerifyStatus: ContactVerifyStatus;
  backupSource: string | null;
  verifiedCount: number;
  provenanceNotes: string[];
  partialErrors: string[];
}

const DEFAULT_TITLES = [
  "founder",
  "co-founder",
  "owner",
  "proprietor",
  "managing director",
  "lab director",
  "plant head",
  "director",
  "ceo",
  "coo",
  "partner",
  "operations head",
  "operations",
  "service head",
  "workshop manager",
  "facility manager",
  "branch manager",
  "manager",
];

function buildPreferredTitles(industry: string, structure: BusinessStructure): string[] {
  const profile = getIndustryProfile(industry);
  const specific =
    structure === "enterprise_chain"
      ? profile.decisionMakerHierarchy.enterprise
      : structure === "regional_chain"
        ? profile.decisionMakerHierarchy.regionalChain
        : profile.decisionMakerHierarchy.independent;
  return [...specific.map((t) => t.toLowerCase()), ...DEFAULT_TITLES];
}

function titlePriority(title: string | null | undefined, preferredTitles: string[]): number {
  if (!title) return 99;
  const lower = title.toLowerCase();
  for (let i = 0; i < preferredTitles.length; i++) {
    if (lower.includes(preferredTitles[i])) return i;
  }
  return 60;
}

function parseLinkedinResult(title: string, link: string, snippet: string): { name: string; role: string | null; linkedin: string } | null {
  if (!link.toLowerCase().includes("linkedin.com/in/")) return null;
  const cleaned = title.replace(/\s*\|\s*LinkedIn.*$/i, "").trim();
  const parts = cleaned.split(/\s+[-–—]\s+/);
  const rawName = (parts[0] || "").trim();

  if (!rawName || rawName.length < 4 || rawName.length > 50) return null;
  if (/\d|@|http|linkedin|profiles|jobs|hiring/i.test(rawName)) return null;
  const words = rawName.split(/\s+/);
  if (words.length < 2 || words.length > 4) return null;

  let role: string | null = parts[1]?.trim() || null;
  if (role && role.length > 75) role = role.slice(0, 75);

  if (!role && snippet) {
    const m = snippet.match(
      /\b((?:Co-)?Founder|Owner|Managing Director|Lab Director|Plant Head|Director|Operations Manager|Service Head|Workshop Manager|Facility Manager|General Manager|Manager|CEO|COO)\b[^.,;\n]{0,35}/i,
    );
    if (m) role = m[0].trim();
  }

  return { name: rawName, role, linkedin: link.split("?")[0] };
}

function formatContactLine(c: EnrichedContact): string {
  const head = c.title ? `${c.name} — ${c.title}` : c.name;
  const handles = [c.email, c.linkedin].filter(Boolean);
  return handles.length ? `${head} (${handles.join(" | ")})` : head;
}

function formatContactSource(c: EnrichedContact): string {
  if (c.emailStatus === "mx_pattern" && c.emailSourceNote) {
    return c.emailSourceNote;
  }
  switch (c.source) {
    case "linkedin+website":
      return "LinkedIn + Official Website";
    case "linkedin+serper":
      return "LinkedIn + Public Web Search";
    case "website":
      return "Official Website";
    case "serper":
      return "Public Web Search";
    case "linkedin+mx_pattern":
    case "mx_pattern":
      return c.emailSourceNote || "Pattern-matched email — MX verified via DNS";
    case "linkedin+hunter":
      return "LinkedIn + Hunter.io (Fallback)";
    case "hunter":
      return "Hunter.io (Fallback)";
    default:
      return "LinkedIn Public Search";
  }
}

function matchesCandidateByEmail(candidateName: string, hit: NativeEmailHit): boolean {
  const localAlpha = hit.localPart.toLowerCase().replace(/[^a-z]/g, "");
  if (!localAlpha) return false;
  const tokens = candidateName
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z]/g, ""))
    .filter((t) => t.length >= 3);
  return tokens.some((t) => localAlpha.includes(t));
}

/**
 * Industry- and structure-aware Dual-Contact Intelligence.
 * Uses a 100% free, zero-credit pipeline first:
 *   1. Serper LinkedIn decision-maker search
 *   2. Direct website + Serper public email extraction
 *   3. Free Node DNS MX verification + `first@domain` pattern fallback ("Partially verified")
 *   4. Optional Hunter.io fallback ONLY when HUNTER_API_KEY is explicitly configured and primary lacks a directly verified email
 * Never fabricates names or emails; degrades gracefully when external lookups fail.
 */
export async function enrichDualContacts(opts: {
  companyName: string;
  website: string | null;
  city: string;
  phone: string | null;
  industry?: string;
  businessStructure?: BusinessStructure;
  mxResolver?: (domain: string) => Promise<{ exchange: string; priority: number }[]>;
}): Promise<DualContactResult> {
  const candidates: EnrichedContact[] = [];
  const provenanceNotes: string[] = [];
  const partialErrors: string[] = [];
  const domain = extractRootDomain(opts.website);
  const preferredTitles = buildPreferredTitles(opts.industry || "Repair and Servicing", opts.businessStructure || "independent");

  // 1. Targeted Serper LinkedIn search using structure-appropriate titles
  if (hasSerper()) {
    const roleTerms = preferredTitles.slice(0, 5).map((t) => `"${t}"`).join(" OR ");
    const q = `site:linkedin.com/in/ "${opts.companyName}" (${roleTerms} OR "Founder" OR "Owner" OR "Manager")`;
    try {
      const results = await serperSearch(q, { num: 6, gl: "in" });
      for (const r of results) {
        const parsed = parseLinkedinResult(r.title, r.link, r.snippet);
        if (!parsed) continue;
        if (candidates.some((c) => c.name.toLowerCase() === parsed.name.toLowerCase())) continue;

        const hasAuthorityTitle = titlePriority(parsed.role, preferredTitles) < 60;
        candidates.push({
          name: parsed.name,
          title: parsed.role,
          email: null,
          emailStatus: null,
          emailSourceUrl: null,
          emailSourceNote: null,
          linkedin: parsed.linkedin,
          source: "linkedin",
          verifyStatus: hasAuthorityTitle ? "Partially verified" : "Unverified",
          authorityEvidence: hasAuthorityTitle
            ? `LinkedIn profile states "${parsed.role}" at/referencing ${opts.companyName} (email not yet verified).`
            : `LinkedIn profile mentions ${opts.companyName}, but decision-making title/authority is unconfirmed.`,
        });
      }
      if (candidates.length > 0) provenanceNotes.push(`LinkedIn via Serper (${candidates.length} found)`);
    } catch (e) {
      partialErrors.push(`Serper LinkedIn query failed for ${opts.companyName}: ${(e as Error).message}`);
    }
  }

  // 2. Native Zero-Credit Public Email Extraction (Direct website + Serper web search)
  let publicHits: NativeEmailHit[] = [];
  if (domain || opts.website || hasSerper()) {
    try {
      publicHits = await discoverPublicEmails({
        domain,
        website: opts.website,
        companyName: opts.companyName,
        decisionMakerNames: candidates.map((c) => c.name),
      });
      if (publicHits.length > 0) {
        provenanceNotes.push(`Native email scraper (${publicHits.length} public email(s) found)`);
      }
    } catch (e) {
      partialErrors.push(`Native public email extraction failed for ${opts.companyName}: ${(e as Error).message}`);
    }
  }

  const personalHits = publicHits.filter((h) => !h.isGeneric);
  const genericHits = publicHits.filter((h) => h.isGeneric);

  for (const hit of personalHits) {
    const matched = candidates.find((c) => !c.email && matchesCandidateByEmail(c.name, hit));
    if (matched) {
      matched.email = hit.email;
      matched.emailStatus = "public_verified";
      matched.emailSourceUrl = hit.sourceUrl;
      matched.emailSourceNote = `Published publicly at ${hit.sourceUrl}`;
      matched.source = hit.method === "website" ? "linkedin+website" : "linkedin+serper";
      matched.verifyStatus = "Verified";
      matched.authorityEvidence = `${matched.title || "Decision-maker"} corroborated on LinkedIn and publicly published at ${hit.sourceUrl}.`;
    } else if (
      candidates.length === 1 &&
      !candidates[0].email &&
      !hit.inferredName &&
      /^(founder|owner|director|ceo|coo|md|managingdirector)$/i.test(hit.localPart.replace(/[^a-z]/gi, ""))
    ) {
      const only = candidates[0];
      only.email = hit.email;
      only.emailStatus = "public_verified";
      only.emailSourceUrl = hit.sourceUrl;
      only.emailSourceNote = `Published publicly at ${hit.sourceUrl}`;
      only.source = hit.method === "website" ? "linkedin+website" : "linkedin+serper";
      only.verifyStatus = "Verified";
      only.authorityEvidence = `${only.title || "Decision-maker"} corroborated on LinkedIn and leadership email at ${hit.sourceUrl}.`;
    } else if (hit.inferredName && !candidates.some((c) => c.name.toLowerCase() === hit.inferredName!.toLowerCase())) {
      candidates.push({
        name: hit.inferredName,
        title: null,
        email: hit.email,
        emailStatus: "public_verified",
        emailSourceUrl: hit.sourceUrl,
        emailSourceNote: `Published publicly at ${hit.sourceUrl}`,
        linkedin: null,
        source: hit.method,
        verifyStatus: "Partially verified",
        authorityEvidence: `Public personal email ${hit.email} found at ${hit.sourceUrl} (decision-making role unconfirmed).`,
      });
    }
  }

  // Rank candidates by industry-specific role hierarchy + direct verification strength
  candidates.sort((a, b) => {
    const tDiff = titlePriority(a.title, preferredTitles) - titlePriority(b.title, preferredTitles);
    if (tDiff !== 0) return tDiff;
    const scoreA = (a.emailStatus === "public_verified" ? 3 : a.email ? 2 : 0) + (a.linkedin ? 1 : 0);
    const scoreB = (b.emailStatus === "public_verified" ? 3 : b.email ? 2 : 0) + (b.linkedin ? 1 : 0);
    return scoreB - scoreA;
  });

  // 3. Free DNS MX Verification + Pattern Generation (first@domain) for custom domains
  if (
    domain &&
    isEligibleCustomDomainForMx(domain) &&
    candidates.slice(0, 2).some((c) => !c.email && c.name.includes(" ") && !!extractFirstNameSlug(c.name))
  ) {
    const hasMx = await verifyDomainHasMx(domain, opts.mxResolver);
    if (hasMx) {
      for (const c of candidates.slice(0, 2)) {
        if (!c.email && c.name.includes(" ")) {
          const first = extractFirstNameSlug(c.name);
          if (!first) continue;
          const patternEmail = `${first}@${domain}`;
          const note = `Pattern-matched (${patternEmail}) — MX verified via DNS`;
          c.email = patternEmail;
          c.emailStatus = "mx_pattern";
          c.emailSourceUrl = null;
          c.emailSourceNote = note;
          c.source = c.linkedin ? "linkedin+mx_pattern" : "mx_pattern";
          c.verifyStatus = "Partially verified";
          c.authorityEvidence = `${c.title || "Decision-maker"} found on LinkedIn at ${opts.companyName}. ${note} (not directly published on a webpage).`;
          provenanceNotes.push(note);
        }
      }
    }
  }

  // 4. Optional Secondary Fallback: Hunter.io ONLY when HUNTER_API_KEY is explicitly configured
  //    and primary still lacks a directly verified email.
  const primaryHasDirectVerifiedEmail =
    candidates[0]?.emailStatus === "public_verified" || candidates[0]?.emailStatus === "valid";

  if (domain && hunterMode() !== "off" && !primaryHasDirectVerifiedEmail) {
    try {
      const hunterHits = await hunterDomainSearch(domain, 5);
      if (hunterHits.length > 0) provenanceNotes.push(`Hunter fallback domain-search (${hunterHits.length} found)`);
      for (const h of hunterHits) {
        const existing = candidates.find(
          (c) =>
            c.name.toLowerCase() === h.name.toLowerCase() ||
            (c.linkedin && h.linkedin && c.linkedin.toLowerCase() === h.linkedin.toLowerCase()),
        );
        if (existing) {
          if (existing.emailStatus !== "public_verified") {
            existing.email = h.email;
            existing.emailStatus = h.verificationStatus;
            existing.emailSourceUrl = `https://${domain}`;
            existing.emailSourceNote = `Hunter.io fallback (${h.verificationStatus})`;
            existing.title = existing.title || h.role;
            existing.linkedin = existing.linkedin || h.linkedin;
            existing.source = "linkedin+hunter";
            existing.verifyStatus = h.verificationStatus === "valid" ? "Verified" : "Partially verified";
            existing.authorityEvidence = `${existing.title || "Decision-maker"} corroborated across LinkedIn and ${domain} (Hunter fallback ${h.verificationStatus}).`;
          }
        } else {
          const isGeneric = /^(info|support|contact|hello|sales|admin|care|help|service|booking|enquiry|inquiry)@/i.test(h.email);
          if (!isGeneric) {
            const hasAuthorityTitle = titlePriority(h.role, preferredTitles) < 60;
            candidates.push({
              name: h.name,
              title: h.role,
              email: h.email,
              emailStatus: h.verificationStatus,
              emailSourceUrl: `https://${domain}`,
              emailSourceNote: `Hunter.io fallback (${h.verificationStatus})`,
              linkedin: h.linkedin,
              source: "hunter",
              verifyStatus: h.verificationStatus === "valid" && hasAuthorityTitle ? "Verified" : "Partially verified",
              authorityEvidence: `Hunter fallback domain search on ${domain}${h.role ? ` (${h.role})` : " (role unconfirmed)"} — ${h.verificationStatus}.`,
            });
          }
        }
      }
    } catch (e) {
      partialErrors.push(`Hunter domain-search fallback failed for ${domain}: ${(e as Error).message}`);
    }

    for (const c of candidates.slice(0, 2)) {
      if ((!c.email || c.emailStatus === "mx_pattern") && c.name.includes(" ")) {
        try {
          const found = await hunterEmailFinder(domain, c.name);
          if (found) {
            c.email = found.email;
            c.emailStatus = found.verificationStatus;
            c.emailSourceUrl = `https://${domain}`;
            c.emailSourceNote = `Hunter.io fallback (${found.verificationStatus})`;
            c.source = "linkedin+hunter";
            c.verifyStatus = found.verificationStatus === "valid" ? "Verified" : "Partially verified";
            c.authorityEvidence = `${c.title || "Contact"} matched on LinkedIn and verified at ${domain} via Hunter fallback (${found.verificationStatus}).`;
            provenanceNotes.push(`Hunter fallback email-finder (${c.name})`);
          }
        } catch (e) {
          partialErrors.push(`Hunter email-finder fallback failed for ${c.name}: ${(e as Error).message}`);
        }
      }
    }
  }

  // 5. Generic role email attachment if top candidate still has no email
  const fallbackPublicHit = personalHits[0] ?? genericHits[0] ?? null;
  if (candidates[0] && !candidates[0].email && genericHits.length > 0) {
    const gen = genericHits[0];
    candidates[0].email = gen.email;
    candidates[0].emailStatus = "generic_public";
    candidates[0].emailSourceUrl = gen.sourceUrl;
    candidates[0].emailSourceNote = `Generic company email published at ${gen.sourceUrl}`;
    candidates[0].source = gen.method === "website" ? "linkedin+website" : "linkedin+serper";
    candidates[0].verifyStatus = "Partially verified";
    candidates[0].authorityEvidence = `${candidates[0].title || "Decision-maker"} found on LinkedIn; generic business inbox ${gen.email} verified at ${gen.sourceUrl}.`;
  }

  const primary = candidates[0] ?? null;
  const backup = candidates[1] ?? null;

  const primaryVerifyStatus: ContactVerifyStatus = primary
    ? primary.verifyStatus
    : opts.phone
      ? "Unverified"
      : "Not found";

  const personToContact = primary
    ? formatContactLine(primary)
    : fallbackPublicHit
      ? `Branch Manager / Owner — ${fallbackPublicHit.email}${opts.phone ? ` | ${opts.phone}` : ""} (public email from ${fallbackPublicHit.sourceUrl})`
      : opts.phone
        ? `Branch Manager / Owner — Phone: ${opts.phone} (no public LinkedIn/email verified)`
        : "Branch Manager / Reception — verify via Google Maps / site phone";

  const backupContact = backup ? formatContactLine(backup) : NO_BACKUP_TEXT;
  const backupVerifyStatus: ContactVerifyStatus = backup ? backup.verifyStatus : "Not found";

  return {
    personToContact,
    primary,
    primaryVerifyStatus,
    primaryAuthorityEvidence: primary
      ? primary.authorityEvidence
      : fallbackPublicHit
        ? `Public company email ${fallbackPublicHit.email} found at ${fallbackPublicHit.sourceUrl}; named decision-maker not yet verified.`
        : opts.phone
          ? "Only general workshop phone number verified on Google Maps; decision-maker authority unconfirmed."
          : "No verifiable decision-maker or direct phone found.",
    primarySource: primary
      ? formatContactSource(primary)
      : fallbackPublicHit
        ? `Public Web / Website (${fallbackPublicHit.sourceUrl})`
        : opts.phone
          ? "Google Maps Phone"
          : "None",
    backupContact,
    backup,
    backupVerifyStatus,
    backupSource: backup ? formatContactSource(backup) : null,
    verifiedCount: (primary ? 1 : 0) + (backup ? 1 : 0),
    provenanceNotes,
    partialErrors,
  };
}
