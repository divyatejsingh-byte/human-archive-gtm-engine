import { db } from "./db";
import type { ApiProviderUsage, ApiUsageReport } from "./ha-types";

export type TelemetryProvider = "serper" | "native_email" | "zerobounce" | "gemini" | "resend" | "linkedin" | "database";

const PROVIDER_META: Record<
  TelemetryProvider,
  { label: string; unitEstimateUsd: number; costBasis: "estimated" | "free"; pricingNote: string }
> = {
  serper: {
    label: "Serper.dev (Maps / Web / LinkedIn)",
    unitEstimateUsd: 0.001,
    costBasis: "estimated",
    pricingNote: "Estimated at ~$0.001/credit (actual Serper plan billing unavailable via API)",
  },
  native_email: {
    label: "Native Email Scraper + DNS MX (Zero Credit)",
    unitEstimateUsd: 0,
    costBasis: "free",
    pricingNote: "Built-in website/Serper email parser + Node DNS MX verification ($0 / zero credits)",
  },
  zerobounce: {
    label: "ZeroBounce v2 (SMTP Email Verifier)",
    unitEstimateUsd: 0.008,
    costBasis: "estimated",
    pricingNote: "Estimated at ~$0.008/validation beyond free tier (unknown results = 0 credits)",
  },
  gemini: {
    label: "Google Gemini Structured Outputs",
    unitEstimateUsd: 0.0005,
    costBasis: "estimated",
    pricingNote: "Estimated at ~$0.0005/structured scoring or drafting call (actual billing not fetched)",
  },
  resend: {
    label: "Resend Email Dispatch",
    unitEstimateUsd: 0.0008,
    costBasis: "estimated",
    pricingNote: "Estimated at ~$0.0008/live email beyond free tier (dry runs = $0)",
  },
  linkedin: {
    label: "LinkedIn Playwright Dispatch",
    unitEstimateUsd: 0,
    costBasis: "free",
    pricingNote: "Local Chromium automation (no API per-message fee)",
  },
  database: {
    label: "Database (Prisma)",
    unitEstimateUsd: 0,
    costBasis: "free",
    pricingNote: "Local SQLite / configured Postgres instance",
  },
};

export function sanitizeTelemetryError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || "Unknown error");
  // Redact any accidental bearer/key-like substrings
  return raw
    .replace(/Bearer\s+[A-Za-z0-9\-_.]+/gi, "Bearer [REDACTED]")
    .replace(/api_key=[A-Za-z0-9\-_.]+/gi, "api_key=[REDACTED]")
    .replace(/re_[A-Za-z0-9_]{10,}/g, "[REDACTED_RESEND_KEY]")
    .replace(/AIza[A-Za-z0-9\-_]{10,}/g, "[REDACTED_GEMINI_KEY]")
    .slice(0, 260);
}

export async function logApiRequest(params: {
  runId?: string | null;
  provider: TelemetryProvider;
  operation: string;
  status: "success" | "failed" | "skipped";
  retries?: number;
  durationMs: number;
  creditsUsed?: number;
  actualCostUsd?: number | null;
  errorMessage?: unknown;
}): Promise<void> {
  try {
    const meta = PROVIDER_META[params.provider];
    const credits = Math.max(0, params.creditsUsed ?? (params.status === "success" ? 1 : 0));
    const estCost =
      params.actualCostUsd !== undefined && params.actualCostUsd !== null
        ? params.actualCostUsd
        : params.status === "success" && meta.costBasis === "estimated"
          ? Math.round(credits * meta.unitEstimateUsd * 10000) / 10000
          : 0;

    await db.apiRequestLog.create({
      data: {
        runId: params.runId ?? null,
        provider: params.provider,
        operation: params.operation,
        status: params.status,
        retries: Math.max(0, params.retries ?? 0),
        durationMs: Math.max(0, Math.round(params.durationMs)),
        creditsUsed: credits,
        actualCostUsd: params.actualCostUsd ?? null,
        estimatedCostUsd: estCost,
        costBasis: params.actualCostUsd !== undefined && params.actualCostUsd !== null ? "actual" : meta.costBasis,
        errorMessage: params.errorMessage ? sanitizeTelemetryError(params.errorMessage) : null,
      },
    });
  } catch {
    // Telemetry logging must never break primary workflows
  }
}

export async function getApiUsageReport(runId?: string): Promise<ApiUsageReport> {
  const [logs, leads] = await Promise.all([
    db.apiRequestLog.findMany({
      where: runId ? { runId } : undefined,
      orderBy: { createdAt: "desc" },
      take: 2000,
    }),
    db.lead.findMany({
      where: runId ? { runId } : undefined,
      select: {
        totalScore: true,
        humanDisqualified: true,
        readinessClass: true,
        primaryVerifyStatus: true,
        humanConfirmedContact: true,
      },
    }),
  ]);

  const order: TelemetryProvider[] = ["serper", "native_email", "zerobounce", "gemini", "resend", "linkedin", "database"];
  const providers: ApiProviderUsage[] = order
    .filter((p) => p !== "database")
    .map((p) => {
      const rows = logs.filter((l) => l.provider === p);
      const successes = rows.filter((r) => r.status === "success").length;
      const failures = rows.filter((r) => r.status === "failed").length;
      const retries = rows.reduce((a, r) => a + r.retries, 0);
      const totalDur = rows.reduce((a, r) => a + r.durationMs, 0);
      const creditsUsed = Math.round(rows.reduce((a, r) => a + r.creditsUsed, 0) * 100) / 100;
      const actualRows = rows.filter((r) => r.actualCostUsd !== null);
      const actualCostUsd =
        actualRows.length > 0 ? Math.round(actualRows.reduce((a, r) => a + (r.actualCostUsd ?? 0), 0) * 10000) / 10000 : null;
      const estimatedCostUsd = Math.round(rows.reduce((a, r) => a + r.estimatedCostUsd, 0) * 10000) / 10000;

      return {
        provider: p,
        label: PROVIDER_META[p].label,
        requests: rows.length,
        successes,
        failures,
        retries,
        avgDurationMs: rows.length > 0 ? Math.round(totalDur / rows.length) : 0,
        creditsUsed,
        actualCostUsd,
        estimatedCostUsd,
        costBasis: actualCostUsd !== null ? "actual" : PROVIDER_META[p].costBasis,
        pricingNote: PROVIDER_META[p].pricingNote,
      };
    });

  const nonDbLogs = logs.filter((l) => l.provider !== "database");
  const totalRequests = nonDbLogs.length;
  const totalSuccesses = nonDbLogs.filter((l) => l.status === "success").length;
  const totalFailures = nonDbLogs.filter((l) => rStatusIsFailed(l.status)).length;
  const totalRetries = nonDbLogs.reduce((a, r) => a + r.retries, 0);
  const avgDurationMs = totalRequests > 0 ? Math.round(nonDbLogs.reduce((a, r) => a + r.durationMs, 0) / totalRequests) : 0;
  const actualCostRows = nonDbLogs.filter((r) => r.actualCostUsd !== null);
  const actualCostUsd =
    actualCostRows.length > 0 ? Math.round(actualCostRows.reduce((a, r) => a + (r.actualCostUsd ?? 0), 0) * 10000) / 10000 : null;
  const estimatedCostUsd = Math.round(nonDbLogs.reduce((a, r) => a + r.estimatedCostUsd, 0) * 10000) / 10000;

  const discoveredBusinesses = leads.length;
  const qualifiedBusinesses = leads.filter(
    (l) => !l.humanDisqualified && l.readinessClass !== "DISQUALIFIED" && l.totalScore >= 50,
  ).length;
  const verifiedContacts = leads.filter(
    (l) => l.humanConfirmedContact || l.primaryVerifyStatus === "Verified",
  ).length;

  return {
    isLiveTelemetry: true,
    providers,
    totals: {
      totalRequests,
      totalSuccesses,
      totalFailures,
      totalRetries,
      avgDurationMs,
      actualCostUsd,
      estimatedCostUsd,
    },
    unitEconomics: {
      discoveredBusinesses,
      qualifiedBusinesses,
      verifiedContacts,
      costPerDiscoveredUsd:
        discoveredBusinesses > 0 && totalRequests > 0 ? Math.round((estimatedCostUsd / discoveredBusinesses) * 10000) / 10000 : null,
      costPerQualifiedUsd:
        qualifiedBusinesses > 0 && totalRequests > 0 ? Math.round((estimatedCostUsd / qualifiedBusinesses) * 10000) / 10000 : null,
      costPerVerifiedContactUsd:
        verifiedContacts > 0 && totalRequests > 0 ? Math.round((estimatedCostUsd / verifiedContacts) * 10000) / 10000 : null,
      costBasis: "estimated",
    },
  };
}

function rStatusIsFailed(status: string): boolean {
  return status === "failed";
}
