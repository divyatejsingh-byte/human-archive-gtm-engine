import { NextResponse } from "next/server";
import { getDemoLinkedinUrl, getDemoRecipientEmail, getDemoWhatsappNumber, isSafeDemoMode } from "@/config/human-archive";
import { authConfigured } from "@/lib/auth";
import { serperToday, creditsToday } from "@/lib/credits";
import { getDailyOutreachCounts } from "@/lib/ha-outreach";
import { hunterMode } from "@/lib/hunter";

export const dynamic = "force-dynamic";

export async function GET() {
  const [daily, serperUsage, hunterUsage] = await Promise.all([
    getDailyOutreachCounts().catch(() => ({ emailsToday: 0, emailCap: 25, dmsToday: 0, dmCap: 15 })),
    serperToday().catch(() => ({ calls: 0, credits: 0 })),
    creditsToday().catch(() => ({ credits: 0, limit: 100 })),
  ]);

  return NextResponse.json({
    serper: process.env.SERPER_API_KEY ? "live" : "off",
    gemini: process.env.GEMINI_API_KEY ? "live" : "fallback",
    nativeEmail: "active",
    emailDiscoveryMode: hunterMode() !== "off" ? "native+hunter_fallback" : "native_zero_credit",
    hunter: hunterMode(),
    resend: process.env.RESEND_API_KEY ? "live" : "dry_run",
    linkedin: process.env.LINKEDIN_PLAYWRIGHT_EXEC === "true" ? "playwright" : "safe_log",
    safeDemoMode: isSafeDemoMode(),
    demoRecipientEmail: getDemoRecipientEmail(),
    demoLinkedinUrl: getDemoLinkedinUrl(),
    demoWhatsappNumber: getDemoWhatsappNumber(),
    authEnabled: authConfigured(),
    daily,
    usage: {
      serperCreditsToday: serperUsage.credits,
      hunterCreditsToday: hunterUsage.credits,
    },
  });
}
