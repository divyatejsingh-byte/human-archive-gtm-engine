import { NextResponse } from "next/server";
import { synthesizeWhitespace } from "@/lib/competitors";

export const maxDuration = 120;

/** Re-run only the cross-competitor whitespace synthesis (one Gemini call) over the stored profiles. */
export async function POST() {
  try {
    return NextResponse.json(await synthesizeWhitespace());
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
