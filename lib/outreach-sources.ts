import type { Company } from "./ui-types";

/**
 * The sources behind an email: every link, page title and quoted snippet the sender can open to check a claim before approving.
 * Built only from what we actually hold (scraped pages, the news hook, Google-grounded facts, the analyst's own context, or a demo record).
 */
export interface SourceRef {
  id: string;
  label: string;        // plain-language type: "Firm newsroom", "Careers / tech stack page", "Verified demo dataset record"...
  title: string;
  url: string | null;
  quote: string;        // the snippet that backs a claim ("" when we only hold the link)
  usedByDraft: boolean; // listed as evidence for the current draft
  backs: (1 | 2 | 3 | 4)[]; // which email parts the quote overlaps with (by shared names, figures and distinctive words)
}

const KIND_LABEL: Record<string, string> = {
  home: "Company website", about: "About page", locations: "Locations page", careers: "Careers / tech stack page", news: "News or press page",
  newsroom: "Firm newsroom", press: "Press release", leadership: "Leadership page", offices: "Offices page", other: "Web page",
};
const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
const toks = (s: string) => new Set((s.toLowerCase().match(/[a-z]{6,}|\d{2,}/g) ?? []));

/** A ~220 character window of `text`, centred on the first of `needles` that appears in it (else the start). */
export function snippet(text: string, needles: string[] = [], max = 220): string {
  const t = clean(text);
  if (t.length <= max) return t;
  const low = t.toLowerCase();
  let at = -1;
  for (const n of needles) { const i = low.indexOf(n.toLowerCase()); if (i >= 0) { at = i; break; } }
  const start = at < 0 ? 0 : Math.max(0, at - Math.floor(max / 3));
  const out = t.slice(start, start + max).trim();
  return `${start > 0 ? "… " : ""}${out}${start + max < t.length ? " …" : ""}`;
}

/** Which of the four parts of the draft share distinctive words or figures with a quote. */
function backsOf(quote: string, parts: { id: 1 | 2 | 3 | 4; text: string }[]): (1 | 2 | 3 | 4)[] {
  const q = toks(quote);
  if (!q.size) return [];
  return parts.filter((p) => { const t = toks(p.text); let n = 0; for (const x of t) if (q.has(x)) n++; return n >= 2; }).map((p) => p.id);
}

export function buildSources(c: Company, partTexts: { id: 1 | 2 | 3 | 4; text: string }[] = []): SourceRef[] {
  const out: SourceRef[] = [];
  const used = new Set(c.draft?.evidenceUrls ?? []);
  const push = (s: Omit<SourceRef, "id" | "backs" | "usedByDraft"> & { usedByDraft?: boolean }) =>
    out.push({ ...s, id: `s${out.length + 1}`, usedByDraft: s.usedByDraft ?? (!!s.url && used.has(s.url)), backs: backsOf(s.quote, partTexts) });

  // Verified demo dataset: each record already carries its own page, title and verbatim quote.
  for (const s of c.demo?.sources ?? []) push({ label: "Verified demo dataset record", title: s.title || KIND_LABEL[s.kind] || "Web page", url: s.url, quote: s.quote, usedByDraft: true });

  // Demo records already carry their pages as sources (the snapshots are copies of them), so only live records list snapshots.
  for (const s of c.demo ? [] : c.snapshots) {
    const needles = [c.newsHook ?? "", ...(c.painSignals ?? [])].filter(Boolean).map((x) => x.slice(0, 40));
    push({ label: KIND_LABEL[s.kind] ?? "Web page", title: `${KIND_LABEL[s.kind] ?? s.kind} · ${hostOf(s.url)}`, url: s.url, quote: snippet(s.excerpt, needles) });
  }
  // Evidence URLs the draft cites that are not scraped pages (for example a news article link).
  for (const u of c.draft?.evidenceUrls ?? []) if (!out.some((s) => s.url === u)) push({ label: "Web page", title: hostOf(u), url: u, quote: "", usedByDraft: true });

  if (c.newsHook && !c.demo) {
    const m = c.newsHook.match(/\((https?:[^)\s]+)\)/);
    push({ label: "News item", title: "News hook", url: m?.[1] ?? null, quote: clean(c.newsHook.replace(/\s*\(https?:[^)]*\)/, "")), usedByDraft: true });
  }
  for (const [key, g] of Object.entries(c.grounded ?? {})) {
    push({ label: "Found by Google Search", title: key.replace(/_/g, " "), url: g.sources[0]?.uri ?? null, quote: clean(g.quote), usedByDraft: false });
  }
  if (c.customContext) push({ label: "Your own context", title: "Analyst-provided context", url: null, quote: snippet(c.customContext), usedByDraft: true });

  return out.sort((a, b) => Number(b.usedByDraft) - Number(a.usedByDraft) || b.backs.length - a.backs.length);
}

/** The facts about a company that count as "company-specific" when judging a hook (names, places, figures, news). */
export function companyFacts(c: Company): string[] {
  return [
    c.newsHook ?? "", c.customContext ?? "",
    ...(c.demo?.growth ?? []).map((g) => g.headline),
    ...(c.demo?.practiceAreas ?? []),
    c.estimatedLocations ? `${c.estimatedLocations} offices` : "",
    c.detectedTools.join(" "),
    ...(c.painSignals ?? []),
  ].filter(Boolean);
}

/** Splits an email body into the parts the rubric found, for `backs` matching. */
export function partTexts(parts: { id: 1 | 2 | 3 | 4; excerpt: string | null }[]) {
  return parts.filter((p) => p.excerpt).map((p) => ({ id: p.id, text: p.excerpt! }));
}
