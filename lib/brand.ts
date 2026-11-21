import * as cheerio from "cheerio";

// Words that describe what a firm does or a page's role, not who the firm is.
const GENERIC = new Set([
  "advisory", "tax", "audit", "accounting", "assurance", "consulting", "services", "service", "solutions", "solution",
  "home", "homepage", "welcome", "official", "site", "website", "and", "the", "of", "for", "to", "a", "llp", "llc", "inc", "cpa", "cpas",
  "firm", "company", "group", "global", "professional", "business", "main", "page", "about", "us", "index", "login",
]);

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** True when a string is only generic service/page words ("Advisory, Tax and Audit Services", "Home"). */
export function isGenericName(name: string | null | undefined): boolean {
  const w = words(name ?? "");
  return !w.length || w.every((x) => GENERIC.has(x)) || /^unknown$/i.test((name ?? "").trim());
}

/** First label of the registrable domain: withum.com -> withum, smith-cpa.co.uk -> smith-cpa. */
export function domainStem(domain: string): string {
  const labels = domain.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0].split(".");
  const second = new Set(["co", "com", "org", "net", "gov", "edu", "ac"]);
  if (labels.length >= 3 && second.has(labels[labels.length - 2])) return labels[labels.length - 3];
  return labels.length >= 2 ? labels[labels.length - 2] : labels[0];
}

/** withum.com -> "Withum"; smith-cpa.com -> "Smith Cpa". */
export function stemToName(domain: string): string {
  return domainStem(domain).split(/[-_]+/).filter(Boolean).map((p) => p[0].toUpperCase() + p.slice(1)).join(" ");
}

const clean = (s: unknown) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim() : "");
const usable = (s: string) => s.length >= 2 && s.length <= 60 && !isGenericName(s);

function jsonLdNames(html: string): { org: string[]; site: string[] } {
  const $ = cheerio.load(html);
  const org: string[] = [];
  const site: string[] = [];
  const visit = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(visit);
    const o = node as Record<string, unknown>;
    const types = ([] as unknown[]).concat(o["@type"] ?? []).map((t) => String(t));
    const name = clean(o.name) || clean(o.legalName);
    if (name && types.some((t) => /(^|\/)(Organization|Corporation|LocalBusiness|ProfessionalService|AccountingService|LegalService|FinancialService|NGO)$/i.test(t))) org.push(name);
    if (name && types.some((t) => /(^|\/)WebSite$/i.test(t))) site.push(name);
    if (o["@graph"]) visit(o["@graph"]);
    for (const k of ["publisher", "author", "provider", "isPartOf"]) if (o[k]) visit(o[k]);
  };
  $('script[type="application/ld+json"]').each((_, el) => {
    try { visit(JSON.parse($(el).contents().text())); } catch { /* malformed JSON-LD: ignore */ }
  });
  return { org, site };
}

/**
 * Resolve the canonical brand name from a home page, in strict priority order:
 *  1. JSON-LD Organization.name, then WebSite.name
 *  2. <meta property="og:site_name">
 *  3. a <title> segment that matches the domain's brand token (generic phrases are discarded)
 *  4. the capitalized domain stem (withum.com -> "Withum")
 */
export function extractBrandName(html: string, domain: string): { name: string; source: "json-ld" | "og:site_name" | "title" | "domain" } {
  const ld = jsonLdNames(html);
  for (const n of [...ld.org, ...ld.site]) if (usable(n)) return { name: n, source: "json-ld" };

  const $ = cheerio.load(html);
  const og = clean($('meta[property="og:site_name"]').attr("content") ?? $('meta[name="og:site_name"]').attr("content"));
  if (og && usable(og)) return { name: og, source: "og:site_name" };

  const stem = norm(domainStem(domain));
  const title = clean($("title").first().text());
  const segments = title.split(/\s*[|\-–—:]\s*/).map(clean).filter(Boolean).filter((s) => !isGenericName(s));
  const match = segments.find((s) => {
    const n = norm(s);
    return n.length >= 3 && (n === stem || n.includes(stem) || stem.includes(n));
  });
  if (match && usable(match)) return { name: match, source: "title" };

  return { name: stemToName(domain), source: "domain" };
}

/** Pick the name to store: Gemini's name unless it is generic (a tagline or service list), then the scraped brand name. */
export function resolveCompanyName(geminiName: string | null | undefined, scrapedName: string | null | undefined, domain: string): string {
  const g = clean(geminiName);
  if (g && g.length <= 80 && !isGenericName(g) && norm(g) !== norm(domain)) return g;
  const s = clean(scrapedName);
  if (s && !isGenericName(s)) return s;
  return stemToName(domain);
}
