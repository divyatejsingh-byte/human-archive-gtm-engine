import { NextResponse } from "next/server";
import { hunterMode } from "@/lib/hunter";
import { strictMode } from "@/lib/strict";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    gemini: process.env.GEMINI_API_KEY ? "live" : "mock",
    hunter: hunterMode(),
    strict: strictMode(),
    resend: process.env.RESEND_API_KEY ? "live" : "dry_run",
    apollo: process.env.APOLLO_API_KEY ? "live" : "off",
    serper: process.env.SERPER_API_KEY ? "live" : "off",
  });
}
