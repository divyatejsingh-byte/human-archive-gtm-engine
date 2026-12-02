import { NextResponse } from "next/server";
import { readBody, strList, publicError } from "@/lib/http";
import { discoverDomains, isCandidateDomain, rootDomain, scrapeDomain } from "@/lib/scraper";

export const maxDuration = 300;

/** Body: { domains?: string[]; queries?: string[]; force?: boolean } — already-scraped domains are skipped (deduped) unless force. For bulk runs use /api/queue. */
export async function POST(req: Request) {
  const b = await readBody(req);
  const force = !!b.force;
  // Every typed domain must be a real public company site (no IPs, ports, internal names); searches are capped because each one is a paid call.
  const domains = strList(b.domains, 15, 253).map((d) => rootDomain(d)).filter((d) => isCandidateDomain(d));
  const queries = strList(b.queries, 3, 200);
  try {
    const all = [...domains];
    const discovered: Record<string, string[]> = {};
    for (const q of queries) {
      discovered[q] = await discoverDomains(q, 5);
      all.push(...discovered[q]);
    }
    const unique = [...new Set(all)].slice(0, 15);
    const results = [];
    const deadline = Date.now() + 270_000;
    for (const d of unique) {
      if (Date.now() > deadline) break; // stop cleanly before the platform limit; the rest can be sent again
      results.push(await scrapeDomain(d, { force, delayMs: [2000, 5000] }));
    }
    return NextResponse.json({ discovered, results });
  } catch (e) {
    return NextResponse.json({ error: publicError(e) }, { status: 500 });
  }
}
