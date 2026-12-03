import { execFile } from "child_process";
import path from "path";
import { promisify } from "util";
import { NextResponse } from "next/server";
import { getDemoLinkedinUrl, isSafeDemoMode } from "@/config/human-archive";
import { logCredit } from "@/lib/credits";
import { db, parseJSON } from "@/lib/db";
import { getDailyOutreachCounts } from "@/lib/ha-outreach";
import { logApiRequest } from "@/lib/ha-telemetry";
import { serializeLead } from "@/lib/ha-serialize";
import { getAppSettings } from "@/lib/ha-settings";
import type { DispatchLog } from "@/lib/ha-types";
import { linkedinDispatchSchema } from "@/lib/ha-validation";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const execFileAsync = promisify(execFile);

export async function POST(req: Request) {
  try {
    const raw = await req.json().catch(() => ({}));
    const parsed = linkedinDispatchSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "leadId is required" }, { status: 400 });
    }
    const body = parsed.data;

    const lead = await db.lead.findUnique({ where: { id: body.leadId } });
    if (!lead) return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    if (lead.humanDisqualified || lead.readinessClass === "DISQUALIFIED") {
      return NextResponse.json({ error: "Blocked: lead is disqualified." }, { status: 403 });
    }
    if (lead.cadenceStatus === "replied" || lead.repliedAt) {
      return NextResponse.json({ error: "Auto-stop active: this lead already replied." }, { status: 409 });
    }
    if (lead.linkedinDmSentAt) {
      return NextResponse.json({ error: "Duplicate-send guard: LinkedIn DM was already dispatched for this lead." }, { status: 409 });
    }

    const [counts, settings] = await Promise.all([getDailyOutreachCounts(), getAppSettings()]);
    if (counts.dmCap > 0 && counts.dmsToday >= counts.dmCap) {
      return NextResponse.json({ error: `Daily LinkedIn DM cap reached (${counts.dmsToday}/${counts.dmCap}).` }, { status: 429 });
    }

    const safeDemo = isSafeDemoMode() || settings.safeDemoModeUi;
    const demoLinkedinUrl = getDemoLinkedinUrl();
    const intendedUrl = lead.primaryLinkedin || `LinkedIn search: ${lead.primaryName || lead.companyName}`;
    const targetUrl = safeDemo ? demoLinkedinUrl || "DEMO_LINKEDIN_URL (not set — safe-mode dry run)" : lead.primaryLinkedin || "";

    if (!safeDemo && !lead.primaryLinkedin) {
      return NextResponse.json({ error: "Live LinkedIn DM blocked: no verified LinkedIn profile URL for this lead." }, { status: 400 });
    }

    const message = (body.message || lead.openingOutreach).trim();
    const now = new Date();
    let dmMode = safeDemo ? "simulated_safe_demo" : "playwright_dry_run";
    let note = "";

    const shouldRunPlaywright = process.env.LINKEDIN_PLAYWRIGHT_EXEC === "true" && !!targetUrl.startsWith("http");
    const t0 = Date.now();

    if (shouldRunPlaywright) {
      const scriptPath = path.join(process.cwd(), "scripts", "send-linkedin-dm.ts");
      const tsxCli = path.join(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs");
      try {
        const { stdout } = await execFileAsync(
          process.execPath,
          [tsxCli, scriptPath, "--url", targetUrl],
          {
            timeout: 55000,
            env: {
              ...process.env,
              LINKEDIN_DM_MESSAGE: message,
              LINKEDIN_INTENDED_URL: intendedUrl,
            },
          },
        );
        dmMode = safeDemo ? "playwright_safe_demo" : "playwright_live";
        note = `Playwright LinkedIn DM dispatched to ${targetUrl}. Output: ${stdout.trim().slice(0, 140)}`;
        await logApiRequest({ runId: lead.runId, provider: "linkedin", operation: "send-dm", status: "success", durationMs: Date.now() - t0, creditsUsed: 0 });
      } catch (err) {
        const msg = (err as Error).message || "Playwright execution failed";
        await logApiRequest({ runId: lead.runId, provider: "linkedin", operation: "send-dm", status: "failed", durationMs: Date.now() - t0, errorMessage: msg });
        dmMode = safeDemo ? "simulated_safe_demo" : "playwright_error";
        note = safeDemo
          ? `Safe Demo Mode DM logged for ${targetUrl} (Playwright browser unavailable: ${msg.slice(0, 100)}).`
          : `Playwright error: ${msg.slice(0, 160)}`;
        if (!safeDemo) {
          return NextResponse.json({ error: note }, { status: 502 });
        }
      }
    } else {
      await logApiRequest({ runId: lead.runId, provider: "linkedin", operation: "send-dm-safe-log", status: "skipped", durationMs: Date.now() - t0, creditsUsed: 0 });
      dmMode = safeDemo ? "playwright_safe_demo" : "playwright_dry_run";
      note = safeDemo
        ? demoLinkedinUrl
          ? `Safe Demo Mode: routed LinkedIn DM to DEMO_LINKEDIN_URL (${demoLinkedinUrl}) — intended for ${lead.primaryName || lead.companyName} (${intendedUrl}).`
          : `Safe Demo Mode: logged timestamped DM preview for ${lead.primaryName || lead.companyName}. Set DEMO_LINKEDIN_URL + LINKEDIN_PLAYWRIGHT_EXEC=true to execute via Playwright.`
        : `Dry-run logged (set LINKEDIN_PLAYWRIGHT_EXEC=true locally to send live via Playwright).`;
    }

    const logs = parseJSON<DispatchLog[]>(lead.outreachLogs, []);
    logs.unshift({
      at: now.toISOString(),
      channel: "linkedin",
      mode: dmMode,
      target: targetUrl,
      intendedFor: `${lead.primaryName || lead.companyName} (${intendedUrl})`,
      note,
      status: "sent",
    });

    const nextStep = Math.max(lead.cadenceStep, 1);
    const nextFollowUpAt = lead.nextFollowUpAt ?? new Date(now.getTime() + settings.followUpDay1 * 24 * 60 * 60 * 1000);

    const updated = await db.lead.update({
      where: { id: lead.id },
      data: {
        linkedinDmSentAt: now,
        linkedinDmMode: dmMode,
        linkedinDmTarget: targetUrl,
        linkedinDmLog: note,
        cadenceStep: nextStep,
        cadenceStatus: lead.cadenceStatus === "ready" ? "active" : lead.cadenceStatus,
        nextFollowUpAt,
        pipelineStage:
          lead.pipelineStage === "replied" ||
          lead.pipelineStage === "interested" ||
          lead.pipelineStage === "meeting" ||
          lead.pipelineStage === "deployment_opportunity"
            ? lead.pipelineStage
            : "contacted",
        outreachLogs: JSON.stringify(logs.slice(0, 40)),
      },
      include: { auditLogs: { orderBy: { createdAt: "desc" }, take: 30 } },
    });

    await logCredit("linkedin-dm", lead.companyName.slice(0, 60), !shouldRunPlaywright, "linkedin", 1).catch(() => {});

    return NextResponse.json({
      ok: true,
      mode: dmMode,
      safeDemo,
      targetUrl,
      intendedUrl,
      timestamp: now.toISOString(),
      note,
      lead: serializeLead(updated),
    });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
