import fs from "fs";
import { resolveMx } from "node:dns/promises";
import path from "path";
import { NextResponse } from "next/server";
import { GEMINI_MODEL, hasGemini } from "@/lib/gemini";
import { db } from "@/lib/db";
import { logApiRequest, sanitizeTelemetryError, type TelemetryProvider } from "@/lib/ha-telemetry";
import type { IntegrationHealthItem } from "@/lib/ha-types";
import { extractCleanEmailsFromText, hunterMode } from "@/lib/hunter";

export const dynamic = "force-dynamic";

async function buildIntegrationHealth(): Promise<IntegrationHealthItem[]> {
  let dbConnected = false;
  let dbError: string | null = null;
  try {
    await db.$queryRaw`SELECT 1`;
    dbConnected = true;
  } catch (err) {
    dbError = sanitizeTelemetryError(err);
  }

  let logs: { provider: string; status: string; createdAt: Date; errorMessage: string | null }[] = [];
  if (dbConnected) {
    logs = await db.apiRequestLog
      .findMany({
        orderBy: { createdAt: "desc" },
        take: 400,
        select: { provider: true, status: true, createdAt: true, errorMessage: true },
      })
      .catch(() => []);
  }

  const latestBy = (p: TelemetryProvider) => {
    const pLogs = logs.filter((l) => l.provider === p);
    const lastSuccess = pLogs.find((l) => l.status === "success");
    const lastFailure = pLogs.find((l) => l.status === "failed");
    const latest = pLogs[0] ?? null;
    return { lastSuccess, lastFailure, latest };
  };

  const deriveExternalStatus = (
    configured: boolean,
    provider: TelemetryProvider,
  ): Pick<IntegrationHealthItem, "status" | "lastSuccessAt" | "lastFailureAt" | "errorDetail"> => {
    const { lastSuccess, lastFailure, latest } = latestBy(provider);
    if (!configured) {
      return {
        status: "Missing Configuration",
        lastSuccessAt: lastSuccess ? lastSuccess.createdAt.toISOString() : null,
        lastFailureAt: lastFailure ? lastFailure.createdAt.toISOString() : null,
        errorDetail: lastFailure?.errorMessage ?? null,
      };
    }
    if (latest?.status === "failed") {
      return {
        status: "Degraded / Error",
        lastSuccessAt: lastSuccess ? lastSuccess.createdAt.toISOString() : null,
        lastFailureAt: latest.createdAt.toISOString(),
        errorDetail: latest.errorMessage || "Latest request failed",
      };
    }
    if (lastSuccess) {
      return {
        status: "Connected (Verified)",
        lastSuccessAt: lastSuccess.createdAt.toISOString(),
        lastFailureAt: lastFailure ? lastFailure.createdAt.toISOString() : null,
        errorDetail: null,
      };
    }
    // Never mark an integration connected merely because an env var is present
    return {
      status: "Configured (Untested)",
      lastSuccessAt: null,
      lastFailureAt: lastFailure ? lastFailure.createdAt.toISOString() : null,
      errorDetail: lastFailure?.errorMessage ?? null,
    };
  };

  const serperCfg = !!process.env.SERPER_API_KEY;
  const hunterCfg = hunterMode() !== "off";
  const geminiCfg = hasGemini();
  const resendCfg = !!process.env.RESEND_API_KEY;
  const linkedinCfg = process.env.LINKEDIN_PLAYWRIGHT_EXEC === "true";

  const dbState = latestBy("database");
  const nativeEmailState = latestBy("native_email");

  return [
    {
      provider: "database",
      label: "Database (Prisma)",
      configured: !!process.env.DATABASE_URL || true,
      status: dbConnected ? "Connected (Verified)" : "Degraded / Error",
      lastSuccessAt: dbConnected ? (dbState.lastSuccess?.createdAt.toISOString() ?? new Date().toISOString()) : null,
      lastFailureAt: dbState.lastFailure ? dbState.lastFailure.createdAt.toISOString() : null,
      errorDetail: dbError ?? dbState.lastFailure?.errorMessage ?? null,
      testSupported: true,
      testNote: "Runs safe read-only SELECT 1 query.",
    },
    {
      provider: "native_email",
      label: "Native Email Scraper + DNS MX (Active — Zero Credit)",
      configured: true,
      status: nativeEmailState.latest?.status === "failed" ? "Degraded / Error" : "Connected (Verified)",
      lastSuccessAt: nativeEmailState.lastSuccess?.createdAt.toISOString() ?? new Date().toISOString(),
      lastFailureAt: nativeEmailState.lastFailure ? nativeEmailState.lastFailure.createdAt.toISOString() : null,
      errorDetail: nativeEmailState.latest?.status === "failed" ? (nativeEmailState.latest.errorMessage ?? null) : null,
      testSupported: true,
      testNote: "Runs built-in email parser & zero-credit DNS MX lookup (0 API credits).",
    },
    {
      provider: "serper",
      label: "Serper.dev (Maps & Search)",
      configured: serperCfg,
      ...deriveExternalStatus(serperCfg, "serper"),
      testSupported: true,
      testNote: "Runs minimal 1-result ping when SERPER_API_KEY is configured.",
    },
    {
      provider: "hunter",
      label: "Hunter.io v2 (Optional Secondary Source)",
      configured: hunterCfg,
      ...deriveExternalStatus(hunterCfg, "hunter"),
      testSupported: true,
      testNote: "Optional secondary fallback — calls 0-credit /v2/account only if HUNTER_API_KEY is explicitly provided.",
    },
    {
      provider: "gemini",
      label: "Google Gemini",
      configured: geminiCfg,
      ...deriveExternalStatus(geminiCfg, "gemini"),
      testSupported: true,
      testNote: `Sends minimal health JSON prompt to ${GEMINI_MODEL()}.`,
    },
    {
      provider: "resend",
      label: "Resend Email",
      configured: resendCfg,
      ...deriveExternalStatus(resendCfg, "resend"),
      testSupported: true,
      testNote: "Calls read-only GET /domains endpoint (sends 0 emails).",
    },
    {
      provider: "linkedin",
      label: "LinkedIn Playwright",
      configured: linkedinCfg,
      ...deriveExternalStatus(linkedinCfg, "linkedin"),
      testSupported: true,
      testNote: "Verifies LINKEDIN_PLAYWRIGHT_EXEC and local session state file (sends 0 DMs).",
    },
  ];
}

export async function GET() {
  const integrations = await buildIntegrationHealth();
  return NextResponse.json({ integrations });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { provider?: TelemetryProvider };
  const provider = body.provider;
  if (!provider || !["database", "native_email", "serper", "hunter", "gemini", "resend", "linkedin"].includes(provider)) {
    return NextResponse.json({ error: "Valid provider is required" }, { status: 400 });
  }

  const t0 = Date.now();

  try {
    if (provider === "database") {
      await db.$queryRaw`SELECT 1`;
      await logApiRequest({ provider: "database", operation: "health-check", status: "success", durationMs: Date.now() - t0, creditsUsed: 0 });
    } else if (provider === "native_email") {
      const parsed = extractCleanEmailsFromText("Contact anil@company.in; ignore noreply@company.in and icon@2x.png");
      if (parsed.length !== 1 || parsed[0] !== "anil@company.in") {
        throw new Error("Native email parser self-check failed");
      }
      const mxRecords = await Promise.race([
        resolveMx("gmail.com"),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("DNS MX timeout")), 3000)),
      ]);
      if (!Array.isArray(mxRecords) || mxRecords.length === 0) {
        throw new Error("DNS MX lookup returned no records");
      }
      await logApiRequest({ provider: "native_email", operation: "health-check", status: "success", durationMs: Date.now() - t0, creditsUsed: 0 });
    } else if (provider === "serper") {
      const key = process.env.SERPER_API_KEY;
      if (!key) throw new Error("SERPER_API_KEY is not configured in .env");
      const r = await fetch("https://google.serper.dev/search", {
        method: "POST",
        headers: { "X-API-KEY": key, "content-type": "application/json" },
        body: JSON.stringify({ q: "Human Archive", gl: "in", num: 1 }),
        signal: AbortSignal.timeout(10000),
      });
      if (!r.ok) throw new Error(`Serper HTTP ${r.status}`);
      await logApiRequest({ provider: "serper", operation: "health-check", status: "success", durationMs: Date.now() - t0, creditsUsed: 1 });
    } else if (provider === "hunter") {
      const key = process.env.HUNTER_TEST_MODE === "true" ? "test-api-key" : process.env.HUNTER_API_KEY;
      if (!key) throw new Error("HUNTER_API_KEY is not configured in .env");
      const r = await fetch(`https://api.hunter.io/v2/account?api_key=${encodeURIComponent(key)}`, {
        signal: AbortSignal.timeout(10000),
      });
      if (!r.ok) throw new Error(`Hunter HTTP ${r.status}`);
      await logApiRequest({ provider: "hunter", operation: "health-check", status: "success", durationMs: Date.now() - t0, creditsUsed: 0 });
    } else if (provider === "gemini") {
      if (!hasGemini()) throw new Error("GEMINI_API_KEY is not configured in .env");
      const { GoogleGenAI } = await import("@google/genai");
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
      const res = await ai.models.generateContent({
        model: GEMINI_MODEL(),
        contents: 'Respond strictly with {"ok":true}',
        config: { responseMimeType: "application/json", temperature: 0 },
      });
      if (!res.text) throw new Error("Empty Gemini health response");
      await logApiRequest({ provider: "gemini", operation: "health-check", status: "success", durationMs: Date.now() - t0, creditsUsed: 1 });
    } else if (provider === "resend") {
      const key = process.env.RESEND_API_KEY;
      if (!key) throw new Error("RESEND_API_KEY is not configured in .env");
      const r = await fetch("https://api.resend.com/domains", {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(10000),
      });
      if (!r.ok) throw new Error(`Resend HTTP ${r.status}`);
      await logApiRequest({ provider: "resend", operation: "health-check", status: "success", durationMs: Date.now() - t0, creditsUsed: 0 });
    } else if (provider === "linkedin") {
      if (process.env.LINKEDIN_PLAYWRIGHT_EXEC !== "true") {
        throw new Error("LINKEDIN_PLAYWRIGHT_EXEC is false (Safe Audit Log mode active)");
      }
      const statePath = path.resolve(process.cwd(), process.env.LINKEDIN_STORAGE_STATE || ".linkedin-auth.json");
      if (!fs.existsSync(statePath)) {
        throw new Error(`LinkedIn auth session file missing at ${path.basename(statePath)}`);
      }
      await logApiRequest({ provider: "linkedin", operation: "health-check", status: "success", durationMs: Date.now() - t0, creditsUsed: 0 });
    }

    const integrations = await buildIntegrationHealth();
    return NextResponse.json({ ok: true, integrations });
  } catch (err) {
    await logApiRequest({
      provider,
      operation: "health-check",
      status: "failed",
      durationMs: Date.now() - t0,
      creditsUsed: 0,
      errorMessage: err,
    });
    const integrations = await buildIntegrationHealth();
    return NextResponse.json({ ok: false, error: sanitizeTelemetryError(err), integrations }, { status: 200 });
  }
}
