import { execFile } from "child_process";
import fs from "fs";
import path from "path";
import { promisify } from "util";
import { NextResponse } from "next/server";
import { isSafeDemoMode } from "@/config/human-archive";
import { logApiRequest, sanitizeTelemetryError } from "@/lib/ha-telemetry";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const execFileAsync = promisify(execFile);

function resolveStoragePath(): string {
  return path.resolve(process.cwd(), process.env.LINKEDIN_STORAGE_STATE || ".linkedin-auth.json");
}

function upsertEnvVar(key: string, value: string): void {
  process.env[key] = value;
  const envPath = path.join(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;

  const raw = fs.readFileSync(envPath, "utf8");
  const lines = raw.split(/\r?\n/);
  const escaped = value.includes(" ") ? `"${value}"` : value;
  let replaced = false;
  const nextLines = lines.map((line) => {
    if (line.startsWith(`${key}=`)) {
      replaced = true;
      return `${key}=${escaped}`;
    }
    return line;
  });
  if (!replaced) nextLines.push(`${key}=${escaped}`);
  fs.writeFileSync(envPath, nextLines.join("\n"), "utf8");
}

function normalizeLinkedinUrl(input: string | undefined): string | null {
  const trimmed = (input || "").trim();
  if (!trimmed) return null;
  const withProto = trimmed.startsWith("http://") || trimmed.startsWith("https://")
    ? trimmed
    : `https://${trimmed.replace(/^\/+/, "")}`;
  try {
    const u = new URL(withProto);
    if (!u.hostname.toLowerCase().includes("linkedin.com")) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export async function GET() {
  const storagePath = resolveStoragePath();
  const hasSessionFile = fs.existsSync(storagePath);
  const playwrightEnabled = process.env.LINKEDIN_PLAYWRIGHT_EXEC === "true";
  return NextResponse.json({
    connected: playwrightEnabled && hasSessionFile,
    playwrightEnabled,
    hasSessionFile,
    demoLinkedinUrl: process.env.DEMO_LINKEDIN_URL || "",
    safeDemoMode: isSafeDemoMode(),
  });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    liAt?: string;
    demoLinkedinUrl?: string;
    verifyOnly?: boolean;
  };

  const storagePath = resolveStoragePath();
  let wroteNewSession = false;
  const t0 = Date.now();

  try {
    if (body.demoLinkedinUrl !== undefined && body.demoLinkedinUrl.trim() !== "") {
      const normalized = normalizeLinkedinUrl(body.demoLinkedinUrl);
      if (!normalized) {
        return NextResponse.json(
          { ok: false, error: "Please enter a valid LinkedIn profile URL (e.g. https://www.linkedin.com/in/...)." },
          { status: 400 },
        );
      }
      upsertEnvVar("DEMO_LINKEDIN_URL", normalized);
    }

    const rawCookie = (body.liAt || "")
      .trim()
      .replace(/^li_at=/i, "")
      .replace(/^["']|["']$/g, "");

    if (rawCookie) {
      if (rawCookie.length < 20) {
        return NextResponse.json(
          { ok: false, error: "The pasted `li_at` cookie looks too short. Copy the full `li_at` value from Chrome/Edge DevTools." },
          { status: 400 },
        );
      }
      const expires = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30;
      const state = {
        cookies: [
          {
            name: "li_at",
            value: rawCookie,
            domain: ".www.linkedin.com",
            path: "/",
            expires,
            httpOnly: true,
            secure: true,
            sameSite: "None",
          },
          {
            name: "li_at",
            value: rawCookie,
            domain: ".linkedin.com",
            path: "/",
            expires,
            httpOnly: true,
            secure: true,
            sameSite: "None",
          },
        ],
        origins: [],
      };
      fs.writeFileSync(storagePath, JSON.stringify(state, null, 2), "utf8");
      wroteNewSession = true;
    } else if (!fs.existsSync(storagePath)) {
      return NextResponse.json(
        { ok: false, error: "Paste your LinkedIn `li_at` session cookie to connect your local account." },
        { status: 400 },
      );
    }

    const scriptPath = path.join(process.cwd(), "scripts", "send-linkedin-dm.ts");
    const tsxCli = path.join(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs");
    const targetCheckUrl = process.env.DEMO_LINKEDIN_URL || "";

    const { stdout } = await execFileAsync(
      process.execPath,
      targetCheckUrl.startsWith("http")
        ? [tsxCli, scriptPath, "--verify-session", "--url", targetCheckUrl]
        : [tsxCli, scriptPath, "--verify-session"],
      {
        timeout: 55000,
        env: { ...process.env },
      },
    );

    let parsed: { ok?: boolean; messageButtonFound?: boolean | null; targetUrl?: string | null } = {};
    try {
      const lastLine = stdout.trim().split(/\r?\n/).pop() || "{}";
      parsed = JSON.parse(lastLine) as typeof parsed;
    } catch {
      // ignore parse edge
    }

    upsertEnvVar("LINKEDIN_PLAYWRIGHT_EXEC", "true");
    await logApiRequest({
      provider: "linkedin",
      operation: "verify-session",
      status: "success",
      durationMs: Date.now() - t0,
      creditsUsed: 0,
    });

    return NextResponse.json({
      ok: true,
      connected: true,
      messageButtonFound: parsed.messageButtonFound ?? null,
      targetUrl: parsed.targetUrl ?? targetCheckUrl,
      demoLinkedinUrl: process.env.DEMO_LINKEDIN_URL || "",
    });
  } catch (err) {
    if (wroteNewSession && fs.existsSync(storagePath)) {
      fs.unlinkSync(storagePath);
    }
    upsertEnvVar("LINKEDIN_PLAYWRIGHT_EXEC", "false");
    const message = sanitizeTelemetryError(err);
    await logApiRequest({
      provider: "linkedin",
      operation: "verify-session",
      status: "failed",
      durationMs: Date.now() - t0,
      creditsUsed: 0,
      errorMessage: message,
    });
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

export async function DELETE() {
  const storagePath = resolveStoragePath();
  if (fs.existsSync(storagePath)) {
    fs.unlinkSync(storagePath);
  }
  upsertEnvVar("LINKEDIN_PLAYWRIGHT_EXEC", "false");
  return NextResponse.json({ ok: true, connected: false });
}
