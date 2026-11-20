import { NextResponse } from "next/server";
import { discoverDomains, scrapeDomain } from "@/lib/scraper";

export const maxDuration = 300;

/** Body: { domains?: string[]; queries?: string[]; force?: boolean } — already-scraped domains are skipped (deduped) unless force. For bulk runs use /api/queue. */
export async function POST(req: Request) {
  const { domains = [], queries = [], force } = (await req.json().catch(() => ({}))) as { domains?: string[]; queries?: string[]; force?: boolean };
  try {
    const all = [...domains];
    const discovered: Record<string, string[]> = {};
    for (const q of queries) {
      discovered[q] = await discoverDomains(q, 5);
      all.push(...discovered[q]);
    }
    const unique = [...new Set(all)].slice(0, 15);
    const results = [];
    for (const d of unique) results.push(await scrapeDomain(d, { force: !!force, delayMs: [2000, 5000] }));
    return NextResponse.json({ discovered, results });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
