import { NextResponse } from "next/server";
import { hunterMode } from "@/lib/hunter";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    gemini: process.env.GEMINI_API_KEY ? "live" : "mock",
    hunter: hunterMode(),
    resend: process.env.RESEND_API_KEY ? "live" : "dry_run",
  });
}
