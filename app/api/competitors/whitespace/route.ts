import { NextResponse } from "next/server";
import { publicError } from "@/lib/http";
import { synthesizeWhitespace } from "@/lib/competitors";

export const maxDuration = 120;

/** Re-run only the cross-competitor whitespace synthesis (one Gemini call) over the stored profiles. */
export async function POST() {
  try {
    return NextResponse.json(await synthesizeWhitespace());
  } catch (e) {
    return NextResponse.json({ error: publicError(e) }, { status: 500 });
  }
}
