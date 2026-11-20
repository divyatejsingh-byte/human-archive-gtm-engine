import { NextResponse } from "next/server";
import { requalifyAll } from "@/lib/analyze";

export const maxDuration = 300;

/**
 * Re-score every scraped company against the CURRENT IcpConfig using stored facts
 * (no re-scraping, no Hunter calls). Companies without stored facts are re-extracted from their saved snapshots.
 */
export async function POST() {
  try {
    return NextResponse.json(await requalifyAll());
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
