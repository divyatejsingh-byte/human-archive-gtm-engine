import { assertCreditBudget, logCredit } from "./credits";
import { logApiRequest } from "./ha-telemetry";

const ZB_BASE = "https://api.zerobounce.net/v2";

export const zerobounceMode = (): "live" | "off" =>
  process.env.ZEROBOUNCE_API_KEY && process.env.ZEROBOUNCE_API_KEY.trim().length > 0 ? "live" : "off";

const zbApiKey = () => (process.env.ZEROBOUNCE_API_KEY || "").trim();

export interface ZeroBounceValidationResult {
  address: string;
  status: string;
  subStatus: string;
  smtpProvider: string | null;
  mxFound: boolean;
  mxRecord: string | null;
}

/**
 * Checks remaining ZeroBounce validation credits (0 credits consumed).
 */
export async function zerobounceGetCredits(): Promise<{ credits: number }> {
  const key = zbApiKey();
  if (!key) throw new Error("ZEROBOUNCE_API_KEY is not configured in .env");

  const r = await fetch(`${ZB_BASE}/getcredits?api_key=${encodeURIComponent(key)}`, {
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) {
    throw new Error(`ZeroBounce HTTP ${r.status}`);
  }
  const json = (await r.json()) as { Credits?: string | number; error?: string };
  if (json.error) {
    throw new Error(`ZeroBounce error: ${json.error}`);
  }
  const raw = json.Credits;
  const credits = typeof raw === "number" ? raw : Number(raw);
  if (String(raw) === "-1" || !Number.isFinite(credits) || credits < 0) {
    throw new Error("ZeroBounce rejected API key (invalid Credits response)");
  }
  return { credits };
}

/**
 * Real-time SMTP email verification using ZeroBounce v2 (/v2/validate).
 * Unknown responses do not consume ZeroBounce credits; throws on HTTP/budget failure
 * so callers can degrade gracefully without losing candidate contacts.
 */
export async function zerobounceValidateEmail(
  email: string,
  runId?: string | null,
): Promise<ZeroBounceValidationResult | null> {
  if (zerobounceMode() === "off") return null;
  const trimmed = email.trim().toLowerCase();
  if (!trimmed || !trimmed.includes("@")) return null;

  await assertCreditBudget();

  const domain = trimmed.split("@")[1] || "";
  const t0 = Date.now();
  try {
    const r = await fetch(
      `${ZB_BASE}/validate?api_key=${encodeURIComponent(zbApiKey())}&email=${encodeURIComponent(trimmed)}&ip_address=`,
      { signal: AbortSignal.timeout(12000) },
    );
    if (!r.ok) {
      await logApiRequest({
        runId,
        provider: "zerobounce",
        operation: "email-verify",
        status: "failed",
        durationMs: Date.now() - t0,
        errorMessage: `ZeroBounce HTTP ${r.status}`,
      });
      throw new Error(`ZeroBounce HTTP ${r.status}`);
    }

    const json = (await r.json()) as {
      address?: string;
      status?: string;
      sub_status?: string;
      smtp_provider?: string | null;
      mx_found?: string | boolean;
      mx_record?: string | null;
      error?: string;
    };

    if (json.error) {
      await logApiRequest({
        runId,
        provider: "zerobounce",
        operation: "email-verify",
        status: "failed",
        durationMs: Date.now() - t0,
        errorMessage: json.error,
      });
      throw new Error(`ZeroBounce error: ${json.error}`);
    }

    const status = (json.status || "unknown").toLowerCase();
    const creditsUsed = status === "unknown" ? 0 : 1;

    await logCredit("validate", domain, false, "zerobounce", creditsUsed).catch(() => {});
    await logApiRequest({
      runId,
      provider: "zerobounce",
      operation: "email-verify",
      status: "success",
      durationMs: Date.now() - t0,
      creditsUsed,
    });

    return {
      address: (json.address || trimmed).toLowerCase(),
      status,
      subStatus: (json.sub_status || "").toLowerCase(),
      smtpProvider: json.smtp_provider || null,
      mxFound: json.mx_found === true || String(json.mx_found).toLowerCase() === "true",
      mxRecord: json.mx_record || null,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!msg.startsWith("ZeroBounce HTTP") && !msg.startsWith("ZeroBounce error:")) {
      await logApiRequest({
        runId,
        provider: "zerobounce",
        operation: "email-verify",
        status: "failed",
        durationMs: Date.now() - t0,
        errorMessage: msg,
      });
    }
    throw err;
  }
}
