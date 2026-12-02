import { NextResponse } from "next/server";
import { requalifyAll } from "@/lib/analyze";
import { publicError } from "@/lib/http";
import { withLock } from "@/lib/locks";

export const maxDuration = 300;

/**
 * Re-score every scraped company against the CURRENT IcpConfig using stored facts
 * (no re-scraping, no Hunter calls). Companies without stored facts are re-extracted from their saved snapshots.
 */
export async function POST() {
  try {
    return NextResponse.json(await withLock("requalify-all", () => requalifyAll()));
  } catch (e) {
    const m = publicError(e);
    return NextResponse.json({ error: m }, { status: /already running/.test(m) ? 409 : 500 });
  }
}
