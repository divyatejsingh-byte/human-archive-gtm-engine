import { assertCreditBudget, logCredit } from "./credits";
import { logApiRequest } from "./ha-telemetry";
import { hasSerper, serperSearch } from "./serper";

const BASE = "https://api.hunter.io/v2";

export interface NativeEmailHit {
  email: string;
  localPart: string;
  isGeneric: boolean;
  sourceUrl: string;
  method: "website" | "serper";
  inferredName: string | null;
}

const GENERIC_ROLE_LOCAL_PARTS = new Set([
  "info",
  "contact",
  "contactus",
  "support",
  "help",
  "helpdesk",
  "service",
  "services",
  "care",
  "customercare",
  "hello",
  "hi",
  "sales",
  "enquiry",
  "enquiries",
  "inquiry",
  "inquiries",
  "booking",
  "bookings",
  "appointment",
  "admin",
  "office",
  "mail",
  "desk",
  "reception",
  "frontdesk",
  "feedback",
  "team",
  "hr",
  "jobs",
  "careers",
  "billing",
  "accounts",
  "orders",
  "repair",
  "repairs",
  "workshop",
  "clinic",
  "lab",
  "general",
  "query",
  "connect",
  "reach",
]);

const NOISE_LOCAL_PARTS = new Set([
  "noreply",
  "no-reply",
  "donotreply",
  "do-not-reply",
  "mailer-daemon",
  "postmaster",
  "bounce",
  "notifications",
  "automated",
  "webmaster",
  "hostmaster",
  "privacy",
  "legal",
  "abuse",
  "dmca",
  "gdpr",
  "unsubscribe",
  "test",
  "demo",
  "user",
  "email",
  "name",
  "yourname",
  "someone",
]);

const NOISE_EMAIL_DOMAINS = new Set([
  "example.com",
  "example.org",
  "example.net",
  "test.com",
  "domain.com",
  "email.com",
  "yoursite.com",
  "yourdomain.com",
  "wix.com",
  "wixpress.com",
  "wixstatic.com",
  "sentry.io",
  "squarespace.com",
  "wordpress.com",
  "wordpress.org",
  "shopify.com",
  "godaddy.com",
  "cloudflare.com",
  "google.com",
  "gstatic.com",
  "googleapis.com",
  "w3.org",
  "schema.org",
  "gravatar.com",
  "facebook.com",
  "instagram.com",
  "twitter.com",
  "linkedin.com",
  "youtube.com",
  "whatsapp.com",
  "justdial.com",
  "indiamart.com",
  "sulekha.com",
]);

const ASSET_EXTENSION_RE = /\.(png|jpe?g|gif|webp|svg|ico|css|js|woff2?|ttf|pdf|mp4|avif)$/i;

const WEBMAIL_DOMAINS = new Set([
  "gmail.com",
  "yahoo.com",
  "yahoo.co.in",
  "outlook.com",
  "hotmail.com",
  "rediffmail.com",
]);

export function isGenericRoleEmail(email: string): boolean {
  const local = (email.split("@")[0] || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return GENERIC_ROLE_LOCAL_PARTS.has(local);
}

export function extractCleanEmailsFromText(text: string): string[] {
  if (!text) return [];
  const normalized = text
    .replace(/mailto:/gi, " ")
    .replace(/%20/gi, " ")
    .replace(/&nbsp;|&lt;|&gt;|&quot;|&#64;/gi, (m) => (m.toLowerCase() === "&#64;" ? "@" : " "));

  const matches = normalized.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,24}/g) ?? [];
  const seen = new Set<string>();
  const clean: string[] = [];

  for (const raw of matches) {
    const candidate = raw.toLowerCase().replace(/^[._-]+|[.,;:!?'"()[\]{}<>-]+$/g, "");
    if (!candidate || candidate.length > 80 || candidate.includes("..")) continue;
    const parts = candidate.split("@");
    if (parts.length !== 2) continue;
    const [local, host] = parts;
    if (!local || !host || !host.includes(".")) continue;
    if (ASSET_EXTENSION_RE.test(candidate)) continue;

    const cleanLocal = local.replace(/[^a-z0-9-]/g, "");
    if (
      NOISE_LOCAL_PARTS.has(local) ||
      NOISE_LOCAL_PARTS.has(cleanLocal) ||
      local.startsWith("noreply") ||
      local.startsWith("no-reply") ||
      local.startsWith("donotreply") ||
      local.startsWith("do-not-reply")
    ) {
      continue;
    }

    if (host.includes("wix")) continue;
    if (local === "support" && host.includes("wix")) continue;

    let isNoiseHost = NOISE_EMAIL_DOMAINS.has(host);
    if (!isNoiseHost) {
      for (const nd of NOISE_EMAIL_DOMAINS) {
        if (host.endsWith(`.${nd}`)) {
          isNoiseHost = true;
          break;
        }
      }
    }
    if (isNoiseHost) continue;

    if (!seen.has(candidate)) {
      seen.add(candidate);
      clean.push(candidate);
    }
  }

  return clean;
}

function inferNameFromLocalPart(localPart: string, isGeneric: boolean): string | null {
  if (isGeneric) return null;
  const cleaned = localPart.replace(/\d+/g, "").trim();
  if (cleaned.replace(/[^a-z]/gi, "").length < 2) return null;
  const tokens = localPart
    .split(/[._-]+/)
    .map((t) => t.replace(/[^a-z]/gi, ""))
    .filter((t) => t.length >= 2);
  if (tokens.length === 2) {
    return tokens.map((t) => t[0].toUpperCase() + t.slice(1).toLowerCase()).join(" ");
  }
  return null;
}

function isPublicOriginSafe(urlStr: string): string | null {
  try {
    const u = new URL(urlStr.startsWith("http") ? urlStr : `https://${urlStr}`);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    const h = u.hostname.toLowerCase();
    if (
      !h ||
      h === "localhost" ||
      h === "0.0.0.0" ||
      h === "::1" ||
      h.startsWith("127.") ||
      h.startsWith("10.") ||
      h.startsWith("192.168.") ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
      h.endsWith(".local")
    ) {
      return null;
    }
    return u.origin;
  } catch {
    return null;
  }
}

function hostMatchesDomain(emailHost: string, domain: string | null | undefined): boolean {
  if (!domain) return false;
  const d = domain.toLowerCase();
  const h = emailHost.toLowerCase();
  return h === d || h.endsWith(`.${d}`);
}

function snippetMentionsCompany(text: string, companyName: string, domain: string | null | undefined): boolean {
  const lower = text.toLowerCase();
  if (domain && lower.includes(domain.toLowerCase())) return true;
  const tokens = companyName
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !["pvt", "ltd", "india", "services", "service", "center", "centre", "the", "and"].includes(t));
  if (tokens.length === 0) return false;
  const matched = tokens.filter((t) => lower.includes(t));
  return matched.length >= Math.min(2, tokens.length) || (tokens[0].length >= 5 && lower.includes(tokens[0]));
}

/**
 * 100% free, zero-credit native email discovery using Serper public search + direct website fetching.
 * Never depends on Hunter credits; always preserves exact source URL provenance.
 */
export async function discoverPublicEmails(opts: {
  domain?: string | null;
  website?: string | null;
  companyName: string;
  decisionMakerNames?: string[];
}): Promise<NativeEmailHit[]> {
  const domain = opts.domain?.toLowerCase().replace(/^www\./, "") || null;
  const rawHits: NativeEmailHit[] = [];

  const recordEmail = (email: string, sourceUrl: string, method: "website" | "serper") => {
    const localPart = email.split("@")[0] || "";
    const isGeneric = isGenericRoleEmail(email);
    rawHits.push({
      email,
      localPart,
      isGeneric,
      sourceUrl,
      method,
      inferredName: inferNameFromLocalPart(localPart, isGeneric),
    });
  };

  // A. Targeted Serper public web search
  if (hasSerper()) {
    const queries: string[] = [];
    if (domain) {
      queries.push(`site:${domain} ("@" OR "email" OR "contact")`);
      queries.push(`"${opts.companyName}" "@gmail.com" OR "@${domain}"`);
    } else if (opts.companyName.trim()) {
      queries.push(`"${opts.companyName}" ("@gmail.com" OR "email" OR "contact")`);
    }

    const serperBatches = await Promise.allSettled(
      queries.map((q) => serperSearch(q, { num: 6, gl: "in" })),
    );

    for (const settled of serperBatches) {
      if (settled.status !== "fulfilled") continue;
      for (const r of settled.value) {
        const combinedText = `${r.title} ${r.snippet}`;
        const found = extractCleanEmailsFromText(combinedText);
        if (found.length === 0) continue;
        const mentionsCompany = snippetMentionsCompany(`${combinedText} ${r.link}`, opts.companyName, domain);

        for (const email of found) {
          const emailHost = email.split("@")[1] || "";
          const onDomain = hostMatchesDomain(emailHost, domain);
          const onWebmail = WEBMAIL_DOMAINS.has(emailHost);
          if (onDomain || (onWebmail && mentionsCompany)) {
            recordEmail(email, r.link, "serper");
          }
        }
      }
    }
  }

  // B. Direct website scraping (homepage, /contact, /about) with strict 4s timeout
  const origin = opts.website
    ? isPublicOriginSafe(opts.website)
    : domain
      ? isPublicOriginSafe(`https://${domain}`)
      : null;

  if (origin) {
    const candidateUrls = Array.from(
      new Set([
        opts.website && isPublicOriginSafe(opts.website) ? opts.website : `${origin}/`,
        `${origin}/contact`,
        `${origin}/about`,
      ]),
    );

    await Promise.allSettled(
      candidateUrls.map(async (targetUrl) => {
        try {
          const r = await fetch(targetUrl, {
            method: "GET",
            headers: {
              "User-Agent": "Mozilla/5.0 (compatible; HumanArchiveBD/1.0)",
              Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8",
            },
            signal: AbortSignal.timeout(4000),
          });
          if (!r.ok) return;
          const html = (await r.text()).slice(0, 250_000);
          const emails = extractCleanEmailsFromText(html);
          const finalUrl = r.url || targetUrl;
          for (const email of emails) {
            const emailHost = email.split("@")[1] || "";
            if (!domain || hostMatchesDomain(emailHost, domain) || WEBMAIL_DOMAINS.has(emailHost)) {
              recordEmail(email, finalUrl, "website");
            }
          }
        } catch {
          // Graceful 4s timeout / fetch error handling
        }
      }),
    );
  }

  // C. Deduplicate (prefer "website" over "serper") and prioritize personal over generic
  const byEmail = new Map<string, NativeEmailHit>();
  for (const hit of rawHits) {
    const existing = byEmail.get(hit.email);
    if (!existing || (existing.method === "serper" && hit.method === "website")) {
      byEmail.set(hit.email, hit);
    }
  }

  const dmTokens = (opts.decisionMakerNames ?? [])
    .flatMap((n) => n.toLowerCase().split(/\s+/))
    .map((t) => t.replace(/[^a-z]/g, ""))
    .filter((t) => t.length >= 3);

  const rankTier = (hit: NativeEmailHit): number => {
    const emailHost = hit.email.split("@")[1] || "";
    const onDomain = hostMatchesDomain(emailHost, domain);
    const localAlpha = hit.localPart.toLowerCase().replace(/[^a-z]/g, "");
    const matchesDm = !hit.isGeneric && dmTokens.some((t) => localAlpha.includes(t));

    if (!hit.isGeneric && matchesDm) return 0;
    if (!hit.isGeneric && onDomain) return 1;
    if (!hit.isGeneric) return 2;
    if (onDomain) return 3;
    return 4;
  };

  return Array.from(byEmail.values()).sort((a, b) => {
    const tierDiff = rankTier(a) - rankTier(b);
    if (tierDiff !== 0) return tierDiff;
    if (a.method !== b.method) return a.method === "website" ? -1 : 1;
    return a.email.localeCompare(b.email);
  });
}

export const hunterMode = (): "live" | "test" | "off" =>
  process.env.HUNTER_TEST_MODE === "true" ? "test" : process.env.HUNTER_API_KEY ? "live" : "off";

const apiKey = () => (process.env.HUNTER_TEST_MODE === "true" ? "test-api-key" : process.env.HUNTER_API_KEY || "");

export interface HunterContactResult {
  name: string;
  role: string | null;
  email: string;
  confidence: number;
  linkedin: string | null;
  verificationStatus: "valid" | "accept_all" | "unknown";
  source: "hunter";
}

interface RawHunterEmail {
  value?: string;
  first_name?: string | null;
  last_name?: string | null;
  position?: string | null;
  confidence?: number;
  linkedin?: string | null;
  verification?: { status?: string | null } | null;
}

/**
 * Live Hunter.io Domain Search for real verified contacts at a business domain.
 * Zero-hallucination rule: never invents or guesses pattern emails when Hunter is off or returns nothing.
 */
export async function hunterDomainSearch(domain: string, limit = 5): Promise<HunterContactResult[]> {
  if (hunterMode() === "off" || !domain) return [];
  if (hunterMode() === "live") {
    try {
      await assertCreditBudget();
    } catch {
      return [];
    }
  }

  const qs = new URLSearchParams({ domain, limit: String(limit) });
  const t0 = Date.now();
  try {
    const r = await fetch(`${BASE}/domain-search?${qs}`, {
      headers: { "X-API-KEY": apiKey() },
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) {
      await logApiRequest({ provider: "hunter", operation: "domain-search", status: "failed", durationMs: Date.now() - t0, errorMessage: `Hunter HTTP ${r.status}` });
      return [];
    }
    const isLive = hunterMode() === "live";
    await logCredit("domain-search", domain, !isLive, "hunter", 1).catch(() => {});
    await logApiRequest({ provider: "hunter", operation: "domain-search", status: "success", durationMs: Date.now() - t0, creditsUsed: isLive ? 1 : 0 });
    const json = (await r.json()) as { data?: { emails?: RawHunterEmail[] } };
    const emails = json.data?.emails ?? [];
    const results: HunterContactResult[] = [];
    for (const e of emails) {
      if (!e.value) continue;
      const fullName = [e.first_name, e.last_name].filter(Boolean).join(" ").trim();
      const vStatus = e.verification?.status;
      if (vStatus === "invalid" || vStatus === "disposable") continue;
      results.push({
        name: fullName || e.value.split("@")[0],
        role: e.position ?? null,
        email: e.value.toLowerCase(),
        confidence: e.confidence ?? 0,
        linkedin: e.linkedin ?? null,
        verificationStatus: vStatus === "valid" ? "valid" : vStatus === "accept_all" ? "accept_all" : "unknown",
        source: "hunter",
      });
    }
    return results;
  } catch (err) {
    await logApiRequest({ provider: "hunter", operation: "domain-search", status: "failed", durationMs: Date.now() - t0, errorMessage: err });
    return [];
  }
}

/**
 * Live Hunter.io Email Finder when we already found a real person's name on LinkedIn.
 */
export async function hunterEmailFinder(
  domain: string,
  fullName: string,
): Promise<{ email: string; confidence: number; verificationStatus: "valid" | "accept_all" | "unknown" } | null> {
  if (hunterMode() === "off" || !domain || !fullName.trim()) return null;
  if (hunterMode() === "live") {
    try {
      await assertCreditBudget();
    } catch {
      return null;
    }
  }

  const parts = fullName.trim().split(/\s+/);
  if (parts.length < 2) return null;
  const first_name = parts[0];
  const last_name = parts.slice(1).join(" ");

  const qs = new URLSearchParams({ domain, first_name, last_name });
  const t0 = Date.now();
  try {
    const r = await fetch(`${BASE}/email-finder?${qs}`, {
      headers: { "X-API-KEY": apiKey() },
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) {
      await logApiRequest({ provider: "hunter", operation: "email-finder", status: "failed", durationMs: Date.now() - t0, errorMessage: `Hunter HTTP ${r.status}` });
      return null;
    }
    const isLive = hunterMode() === "live";
    await logCredit("email-finder", domain, !isLive, "hunter", 1).catch(() => {});
    await logApiRequest({ provider: "hunter", operation: "email-finder", status: "success", durationMs: Date.now() - t0, creditsUsed: isLive ? 1 : 0 });
    const json = (await r.json()) as {
      data?: { email?: string | null; score?: number; verification?: { status?: string | null } };
    };
    const email = json.data?.email;
    if (!email) return null;
    const vStatus = json.data?.verification?.status;
    if (vStatus === "invalid" || vStatus === "disposable") return null;
    return {
      email: email.toLowerCase(),
      confidence: json.data?.score ?? 0,
      verificationStatus: vStatus === "valid" ? "valid" : vStatus === "accept_all" ? "accept_all" : "unknown",
    };
  } catch (err) {
    await logApiRequest({ provider: "hunter", operation: "email-finder", status: "failed", durationMs: Date.now() - t0, errorMessage: err });
    return null;
  }
}
