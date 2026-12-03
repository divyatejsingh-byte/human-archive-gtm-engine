import { getIndustryProfile } from "@/config/industries";
import { matchesRejectedBusinessRule } from "./ha-learning-pure";
import { hasSerper, serperPlaces, serperSearch } from "./serper";
import type { BusinessStructure, DiscoveredBusiness, LearnedRuleRecord, RejectedLeadRecord } from "./ha-types";

/** Aggregator/directory domains excluded as official websites (company mentions inside snippets may still be captured when explicit). */
const AGGREGATOR_HOSTS = new Set([
  "justdial.com",
  "sulekha.com",
  "indiamart.com",
  "tradeindia.com",
  "yellowpages.in",
  "yelp.com",
  "facebook.com",
  "instagram.com",
  "youtube.com",
  "linkedin.com",
  "twitter.com",
  "x.com",
  "reddit.com",
  "quora.com",
  "wikipedia.org",
  "ambitionbox.com",
  "glassdoor.co.in",
  "glassdoor.com",
  "zaubacorp.com",
  "tofler.in",
  "tracxn.com",
  "crunchbase.com",
  "practo.com",
  "1mg.com",
  "mouthshut.com",
  "trustpilot.com",
  "urbancompany.com",
  "nobroker.in",
  "magicbricks.com",
  "olx.in",
  "quikr.com",
  "amazon.in",
  "flipkart.com",
]);

export function extractRootDomain(urlStr: string | null | undefined): string | null {
  if (!urlStr) return null;
  try {
    const u = new URL(urlStr.startsWith("http") ? urlStr : `https://${urlStr}`);
    const host = u.hostname.replace(/^www\./i, "").toLowerCase();
    if (!host || !host.includes(".")) return null;
    if (AGGREGATOR_HOSTS.has(host)) return null;
    for (const agg of AGGREGATOR_HOSTS) {
      if (host.endsWith(`.${agg}`)) return null;
    }
    return host;
  } catch {
    return null;
  }
}

export function normalizeNameSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(
      /\b(pvt|ltd|private|limited|llp|inc|india|services|service|centre|center|workshop|solutions|enterprise|enterprises|lab|labs|laboratory|works)\b/g,
      "",
    )
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 36);
}

export function normalizePhoneDigits(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/[^0-9]/g, "");
  return digits.length >= 8 ? digits.slice(-10) : null;
}

function tokenSetSimilarity(a: string, b: string): number {
  const ta = new Set(
    a
      .toLowerCase()
      .replace(/[^a-z0-9\s]+/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2),
  );
  const tb = new Set(
    b
      .toLowerCase()
      .replace(/[^a-z0-9\s]+/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2),
  );
  if (ta.size === 0 || tb.size === 0) return 0;
  let overlap = 0;
  for (const w of ta) if (tb.has(w)) overlap++;
  return (2 * overlap) / (ta.size + tb.size);
}

function cleanCompanyTitle(raw: string): string {
  const primary = raw.split(/\s+[|\-–—:]\s+/)[0]?.trim() || raw.trim();
  return primary.slice(0, 90);
}

function buildMapsUrl(title: string, city: string, cid?: string, placeId?: string): string {
  if (cid) return `https://www.google.com/maps?cid=${encodeURIComponent(cid)}`;
  if (placeId) return `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(placeId)}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${title} ${city}`)}`;
}

function inferBusinessStructure(title: string, snippet: string, verifiedBranches: number): {
  businessStructure: BusinessStructure;
  centralizedManagement: boolean;
  multiSitePotential: boolean;
} {
  const text = `${title} ${snippet}`.toLowerCase();
  if (
    /\b(samsung|lg|bosch|siemens|reliance|tata|whirlpool|apollo|srl|dr lal|thyrocare|honeywell|abb|schneider)\b/.test(text) ||
    /\b(authorized service|corporate|pan-?india|nationwide)\b/.test(text)
  ) {
    return { businessStructure: "enterprise_chain", centralizedManagement: true, multiSitePotential: true };
  }
  if (verifiedBranches >= 2 || /\b(branches|multi-?city|chain|centres|hubs|locations)\b/.test(text)) {
    return { businessStructure: "regional_chain", centralizedManagement: true, multiSitePotential: true };
  }
  return { businessStructure: "independent", centralizedManagement: false, multiSitePotential: false };
}

function detectDiscoveryRejectionReason(opts: {
  industry: string;
  title: string;
  category?: string;
  snippet?: string;
  reviewCount?: number | null;
  hasWebsite: boolean;
  learnedRules?: LearnedRuleRecord[];
}): string | null {
  const profile = getIndustryProfile(opts.industry);
  const text = `${opts.title} ${opts.category || ""} ${opts.snippet || ""}`.toLowerCase();

  if (opts.learnedRules && opts.learnedRules.length > 0) {
    const learnedMatch = matchesRejectedBusinessRule(text, opts.learnedRules);
    if (learnedMatch) {
      return `Excluded by learned team rule: ${learnedMatch.title}`;
    }
  }

  const hasHandsOnWord =
    profile.handsOnPatterns.test(text) ||
    /\b(repair|service|servicing|workshop|lab|laboratory|refurb|rework|machining|fabrication|welding|assembly|calibration|garage|winding|dental|diagnostic|testing|solar|ev)\b/.test(
      text,
    );

  if (profile.rejectionPatterns.test(text) && !hasHandsOnWord) {
    return profile.rejectionReasons[0] || "Pure retail counter / desk office — no hands-on bench";
  }

  const isTinyKiosk =
    /\b(kiosk|booth|key maker|locksmith kiosk|stall|panwadi|drop-?off counter)\b/.test(text) ||
    (!opts.hasWebsite && typeof opts.reviewCount === "number" && opts.reviewCount < 5);
  if (isTinyKiosk) return "Single-person kiosk (<3 workers)";

  return null;
}

export interface DiscoverOptions {
  industry: string;
  subIndustry?: string;
  cities: string[];
  targetCount: number;
  minWorkers?: number;
  businessSizePref?: string;
  learnedRules?: LearnedRuleRecord[];
}

export interface DiscoverResult {
  businesses: DiscoveredBusiness[];
  rejectedLeads: RejectedLeadRecord[];
  duplicatesRemoved: number;
  queriesRun: string[];
  partialErrors: string[];
}

/**
 * Industry-agnostic, zero-hallucination Business Discovery for Human Archive.
 * - Multi-source Serper Google Maps Places + Google Organic + IndiaMART/Directory search
 * - 5-signal deduplication: domain, phone, Maps CID, address, and fuzzy name similarity
 * - Branch intelligence: distinguishes verified addresses vs estimated branches & ownership structure
 * - Partial-failure resilient: continues across remaining queries when individual requests fail
 */
export async function discoverRealBusinesses(opts: DiscoverOptions): Promise<DiscoverResult> {
  if (!hasSerper()) {
    throw new Error(
      "SERPER_API_KEY is not configured. Live business discovery requires Serper.dev (Google Search + Google Maps Places) to guarantee zero hallucinated companies. Switch to Demo Mode in the header to explore the pre-verified datasets.",
    );
  }

  const cities = opts.cities.map((c) => c.trim()).filter(Boolean);
  if (cities.length === 0) throw new Error("At least one city is required.");

  const profile = getIndustryProfile(opts.industry);
  const target = Math.max(1, Math.min(opts.targetCount, 60));

  const seenKeys = new Set<string>();
  const seenPhones = new Set<string>();
  const seenCids = new Set<string>();
  const seenAddresses = new Set<string>();
  const seenRejected = new Set<string>();
  const businesses: DiscoveredBusiness[] = [];
  const rejectedLeads: RejectedLeadRecord[] = [];
  const queriesRun: string[] = [];
  const partialErrors: string[] = [];
  let duplicatesRemoved = 0;

  const activeRules = (opts.learnedRules ?? []).filter((r) => r.active).slice(0, 10);
  const negativeSuffix = activeRules
    .filter((r) => r.category === "rejected_business_type")
    .map((r) => r.pattern.split(/\s+/)[0]?.replace(/[^a-z0-9]/gi, ""))
    .filter((w): w is string => !!w && w.length >= 4)
    .slice(0, 2)
    .map((w) => `-${w}`)
    .join(" ");

  const queriesPerCity = target <= 5 ? 3 : target <= 15 ? 4 : 6;
  const byCity = new Map<string, string[]>();
  for (const city of cities) {
    const rawQs = profile.buildQueries(city, opts.subIndustry).slice(0, queriesPerCity);
    byCity.set(
      city,
      negativeSuffix ? rawQs.map((q) => (q.includes("site:") ? q : `${q} ${negativeSuffix}`)) : rawQs,
    );
  }

  const interleaved: { city: string; query: string }[] = [];
  for (let i = 0; i < queriesPerCity; i++) {
    for (const city of cities) {
      const q = byCity.get(city)?.[i];
      if (q) interleaved.push({ city, query: q });
    }
  }

  const branchCounter = new Map<string, { addresses: Set<string>; totalReviews: number }>();

  const pushRejected = (entry: Omit<RejectedLeadRecord, "id">) => {
    if (rejectedLeads.length >= 10) return;
    const key = `${normalizeNameSlug(entry.companyName)}|${entry.rejectionReason}`;
    if (!key || seenRejected.has(key)) return;
    seenRejected.add(key);
    rejectedLeads.push({ id: `rej-disc-${rejectedLeads.length + 1}`, ...entry });
  };

  const registerPlace = (item: {
    companyName: string;
    website: string | null;
    mapsUrl: string | null;
    cid?: string;
    city: string;
    businessType: string;
    address: string | null;
    phone: string | null;
    rating: number | null;
    reviewCount: number | null;
    sourceUrl: string;
    snippet: string;
  }) => {
    const cleanName = cleanCompanyTitle(item.companyName);
    if (!cleanName || cleanName.length < 3) return;
    const domain = extractRootDomain(item.website);
    const nameSlug = normalizeNameSlug(cleanName);
    if (!nameSlug) return;

    const cityKey = item.city.toLowerCase().replace(/[^a-z0-9]+/g, "");
    const dedupeKey = domain ? `dom:${domain}` : `loc:${cityKey}:${nameSlug}`;
    const normPhone = normalizePhoneDigits(item.phone);
    const normAddr = item.address ? item.address.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 48) : null;

    // Track multi-branch addresses per brand
    const brandKey = domain ?? `brand:${nameSlug}`;
    const tracker = branchCounter.get(brandKey) ?? { addresses: new Set<string>(), totalReviews: 0 };
    if (item.address) tracker.addresses.add(item.address);
    if (item.reviewCount) tracker.totalReviews += item.reviewCount;
    branchCounter.set(brandKey, tracker);

    // 5-signal duplicate check
    const fuzzyDuplicate = businesses.find(
      (b) =>
        b.city.toLowerCase() === item.city.toLowerCase() &&
        (b.dedupeKey === dedupeKey || tokenSetSimilarity(b.companyName, cleanName) >= 0.82),
    );
    const isDuplicate =
      seenKeys.has(dedupeKey) ||
      (!!normPhone && seenPhones.has(normPhone)) ||
      (!!item.cid && seenCids.has(item.cid)) ||
      (!!normAddr && seenAddresses.has(normAddr)) ||
      !!fuzzyDuplicate;

    if (isDuplicate) {
      duplicatesRemoved++;
      const existing = fuzzyDuplicate ?? businesses.find((b) => b.dedupeKey === dedupeKey);
      if (existing) {
        const verifiedCount = Math.max(1, tracker.addresses.size);
        if (verifiedCount > existing.verifiedBranches) {
          existing.verifiedBranches = verifiedCount;
          existing.estimatedBranches = Math.max(existing.estimatedBranches, verifiedCount);
          existing.multiSitePotential = true;
          existing.businessStructure = existing.businessStructure === "enterprise_chain" ? "enterprise_chain" : "regional_chain";
          existing.centralizedManagement = true;
          existing.reviewCount = Math.max(existing.reviewCount ?? 0, tracker.totalReviews);
          existing.siteSignals = `${verifiedCount} verified locations in ${existing.city} (${tracker.totalReviews} combined Maps reviews${existing.rating ? `, ${existing.rating}★` : ""})`;
        }
      }
      return;
    }

    seenKeys.add(dedupeKey);
    if (normPhone) seenPhones.add(normPhone);
    if (item.cid) seenCids.add(item.cid);
    if (normAddr) seenAddresses.add(normAddr);

    const verifiedBranches = item.address ? Math.max(1, tracker.addresses.size) : 0;
    const estimatedBranches = Math.max(1, verifiedBranches);
    const structure = inferBusinessStructure(cleanName, `${item.businessType} ${item.snippet}`, verifiedBranches);

    const signalParts: string[] = [];
    if (item.reviewCount && item.reviewCount > 0) {
      signalParts.push(`${item.reviewCount} Google Maps reviews${item.rating ? ` (${item.rating}★)` : ""}`);
    }
    if (item.address) signalParts.push(item.address);
    if (item.phone) signalParts.push(`Phone: ${item.phone}`);
    if (item.snippet) signalParts.push(item.snippet.slice(0, 140));

    businesses.push({
      dedupeKey,
      companyName: cleanName,
      website: domain ? `https://${domain}` : null,
      mapsUrl: item.mapsUrl,
      city: item.city,
      businessType: item.businessType || opts.industry,
      address: item.address,
      phone: item.phone,
      rating: item.rating,
      reviewCount: item.reviewCount,
      verifiedBranches,
      estimatedBranches,
      businessStructure: structure.businessStructure,
      centralizedManagement: structure.centralizedManagement,
      multiSitePotential: structure.multiSitePotential,
      siteSignals: signalParts.join(" · ") || `Discovered via Google search in ${item.city}`,
      sourceUrl: item.sourceUrl,
      snippet: item.snippet,
    });
  };

  let anyQuerySucceeded = false;

  // Phase 1: Serper Google Maps Places (skip site:indiamart.com queries for Maps)
  for (const step of interleaved.filter((s) => !s.query.includes("site:"))) {
    if (businesses.length >= target + 8) break;
    queriesRun.push(`maps: ${step.query}`);
    try {
      const places = await serperPlaces(step.query, { num: target <= 5 ? 10 : 20, gl: "in" });
      anyQuerySucceeded = true;
      for (const p of places) {
        if (!p.title) continue;
        const mapsUrl = buildMapsUrl(p.title, step.city, p.cid, p.placeId);
        const validWebsite = extractRootDomain(p.website) ? p.website! : null;
        const rejReason = detectDiscoveryRejectionReason({
          industry: opts.industry,
          title: p.title,
          category: p.category,
          snippet: p.address,
          reviewCount: typeof p.ratingCount === "number" ? p.ratingCount : null,
          hasWebsite: !!validWebsite,
          learnedRules: activeRules,
        });
        if (rejReason) {
          pushRejected({
            companyName: cleanCompanyTitle(p.title),
            website: validWebsite,
            mapsUrl,
            city: step.city,
            businessType: p.category || opts.industry,
            sourceUrl: mapsUrl,
            rejectionReason: rejReason,
            stage: "discovery",
          });
          continue;
        }
        registerPlace({
          companyName: p.title,
          website: validWebsite,
          mapsUrl,
          cid: p.cid,
          city: step.city,
          businessType: p.category || opts.industry,
          address: p.address ?? null,
          phone: p.phoneNumber ?? null,
          rating: typeof p.rating === "number" ? p.rating : null,
          reviewCount: typeof p.ratingCount === "number" ? p.ratingCount : null,
          sourceUrl: mapsUrl,
          snippet: p.category ? `${p.category} in ${p.address ?? step.city}` : p.address ?? "",
        });
      }
    } catch (e) {
      partialErrors.push(`Maps query failed (${step.query}): ${(e as Error).message}`);
    }
  }

  // Phase 2: Serper Organic Search (official websites + IndiaMART supplier profiles)
  if (businesses.length < target + 5) {
    for (const step of interleaved.slice(0, target <= 5 ? 3 : 8)) {
      if (businesses.length >= target + 8) break;
      queriesRun.push(`web: ${step.query}`);
      try {
        const results = await serperSearch(step.query, { num: 10, gl: "in" });
        anyQuerySucceeded = true;
        for (const r of results) {
          const isIndiamartCompany = /indiamart\.com\/[a-z0-9-]+\/?$/i.test(r.link) && !/\/(city|impcat|proddetail)\//i.test(r.link);
          const domain = extractRootDomain(r.link);

          if (!domain && !isIndiamartCompany) {
            pushRejected({
              companyName: cleanCompanyTitle(r.title),
              website: null,
              mapsUrl: null,
              city: step.city,
              businessType: opts.industry,
              sourceUrl: r.link,
              rejectionReason: "Aggregator directory listing — not a direct workshop",
              stage: "discovery",
            });
            continue;
          }
          if (/\/(top-10|best-|blog|news|article|directory|list-of)/i.test(r.link)) {
            pushRejected({
              companyName: cleanCompanyTitle(r.title),
              website: domain ? `https://${domain}` : null,
              mapsUrl: null,
              city: step.city,
              businessType: opts.industry,
              sourceUrl: r.link,
              rejectionReason: "Editorial listicle / blog article — not an operating workshop",
              stage: "discovery",
            });
            continue;
          }
          const rejReason = detectDiscoveryRejectionReason({
            industry: opts.industry,
            title: r.title,
            category: opts.industry,
            snippet: r.snippet,
            hasWebsite: !!domain,
            learnedRules: activeRules,
          });
          if (rejReason) {
            pushRejected({
              companyName: cleanCompanyTitle(r.title),
              website: domain ? `https://${domain}` : null,
              mapsUrl: null,
              city: step.city,
              businessType: opts.industry,
              sourceUrl: r.link,
              rejectionReason: rejReason,
              stage: "discovery",
            });
            continue;
          }
          registerPlace({
            companyName: r.title,
            website: domain ? `https://${domain}` : null,
            mapsUrl: null,
            city: step.city,
            businessType: opts.industry,
            address: null,
            phone: null,
            rating: null,
            reviewCount: null,
            sourceUrl: r.link,
            snippet: r.snippet,
          });
        }
      } catch (e) {
        partialErrors.push(`Web query failed (${step.query}): ${(e as Error).message}`);
      }
    }
  }

  if (!anyQuerySucceeded && partialErrors.length > 0) {
    throw new Error(`All Serper discovery requests failed: ${partialErrors[0]}`);
  }

  // Apply optional businessSizePref boost while preserving grounded ordering
  businesses.sort((a, b) => {
    const sizeBoost = (x: DiscoveredBusiness) => {
      if (opts.businessSizePref === "multi_branch") return x.verifiedBranches >= 2 ? 180 : 0;
      if (opts.businessSizePref === "independent") return x.businessStructure === "independent" ? 150 : 0;
      if (opts.businessSizePref === "large_facility") return (x.reviewCount ?? 0) >= 300 ? 150 : 0;
      return 0;
    };
    const scoreA = sizeBoost(a) + (a.website ? 200 : 0) + Math.min(a.reviewCount ?? 0, 500);
    const scoreB = sizeBoost(b) + (b.website ? 200 : 0) + Math.min(b.reviewCount ?? 0, 500);
    return scoreB - scoreA;
  });

  return {
    businesses: businesses.slice(0, target),
    rejectedLeads: rejectedLeads.slice(0, 10),
    duplicatesRemoved,
    queriesRun,
    partialErrors,
  };
}
