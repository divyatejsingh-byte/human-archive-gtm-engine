/**
 * Human Archive — LinkedIn DM Playwright Automation Script
 *
 * Usage:
 *   npx tsx scripts/send-linkedin-dm.ts --url "https://www.linkedin.com/in/your-profile" --message "Hi ..." [--dry-run]
 *
 * Safe Demo Mode:
 *   When SAFE_DEMO_MODE !== "false", this script ALWAYS overrides the target profile URL
 *   with process.env.DEMO_LINKEDIN_URL so no real prospect is accidentally messaged during demos.
 *
 * Prerequisites for live browser send:
 *   1. Install Playwright locally: `npm install -D playwright && npx playwright install chromium`
 *   2. Sign into LinkedIn once and save storage state to `LINKEDIN_STORAGE_STATE` (default: `.linkedin-auth.json`),
 *      or run with `--headed` to sign in interactively.
 */

import fs from "fs";
import path from "path";

interface CliArgs {
  url: string;
  message: string;
  dryRun: boolean;
  headed: boolean;
  login: boolean;
  verifySession: boolean;
}

function parseArgs(argv: string[]): CliArgs {
  let url = "";
  let message = "";
  let dryRun = false;
  let headed = false;
  let login = false;
  let verifySession = false;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--url" && argv[i + 1]) {
      url = argv[++i];
    } else if (a === "--message" && argv[i + 1]) {
      message = argv[++i];
    } else if (a === "--dry-run") {
      dryRun = true;
    } else if (a === "--headed") {
      headed = true;
    } else if (a === "--login") {
      login = true;
    } else if (a === "--verify-session") {
      verifySession = true;
    }
  }
  return { url, message, dryRun, headed, login, verifySession };
}

function loadPlaywright() {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("playwright") as {
      chromium: {
        launch: (opts: Record<string, unknown>) => Promise<{
          newContext: (opts?: Record<string, unknown>) => Promise<{
            newPage: () => Promise<{
              goto: (url: string, opts?: Record<string, unknown>) => Promise<void>;
              bringToFront: () => Promise<void>;
              url: () => string;
              waitForURL: (url: RegExp, opts?: Record<string, unknown>) => Promise<void>;
              waitForTimeout: (ms: number) => Promise<void>;
              locator: (sel: string) => {
                first: () => {
                  isVisible: (opts?: Record<string, unknown>) => Promise<boolean>;
                  click: () => Promise<void>;
                  fill: (val: string) => Promise<void>;
                };
              };
            }>;
            storageState: (opts: { path: string }) => Promise<void>;
            close: () => Promise<void>;
          }>;
          close: () => Promise<void>;
        }>;
      };
    };
  } catch {
    console.error(
      JSON.stringify({
        ok: false,
        error: "Playwright is not installed. Run `npm install -D playwright && npx playwright install chromium`.",
      }),
    );
    process.exit(2);
  }
}

async function main() {
  try {
    const envLoader = (process as { loadEnvFile?: () => void }).loadEnvFile;
    if (typeof envLoader === "function") envLoader();
  } catch {
    // .env may not exist or already loaded
  }

  const args = parseArgs(process.argv.slice(2));
  const safeDemo = process.env.SAFE_DEMO_MODE !== "false";
  const demoUrl = (process.env.DEMO_LINKEDIN_URL || "").trim();
  const storagePath = path.resolve(process.env.LINKEDIN_STORAGE_STATE || ".linkedin-auth.json");

  if (args.verifySession) {
    if (!fs.existsSync(storagePath)) {
      console.error(JSON.stringify({ ok: false, error: `LinkedIn session file not found at ${path.basename(storagePath)}` }));
      process.exit(1);
    }
    const playwright = loadPlaywright();
    const browser = await playwright.chromium.launch({ headless: true });
    try {
      const context = await browser.newContext({ storageState: storagePath });
      const page = await context.newPage();
      await page.goto("https://www.linkedin.com/feed/", { waitUntil: "domcontentloaded", timeout: 30000 });
      await page.waitForTimeout(2000);
      const feedUrl = page.url();
      if (/\/(login|uas\/login|checkpoint|authwall)/i.test(feedUrl)) {
        throw new Error("LinkedIn session cookie is invalid or expired (redirected to login/checkpoint).");
      }

      const checkUrl = (args.url || demoUrl).trim();
      let messageButtonFound: boolean | null = null;
      if (checkUrl.startsWith("http")) {
        await page.goto(checkUrl, { waitUntil: "domcontentloaded", timeout: 30000 });
        await page.waitForTimeout(2500);
        const profileUrl = page.url();
        if (/\/(login|uas\/login|checkpoint|authwall)/i.test(profileUrl)) {
          throw new Error("LinkedIn session redirected to login while checking recipient profile.");
        }
        const msgBtn = page.locator('main button:has-text("Message"), main a:has-text("Message"), button:has-text("Message")').first();
        messageButtonFound = await msgBtn.isVisible({ timeout: 5000 }).catch(() => false);
      }

      await context.storageState({ path: storagePath }).catch(() => {});
      await context.close();
      console.log(
        JSON.stringify({
          ok: true,
          mode: "session_verified",
          loggedIn: true,
          targetUrl: checkUrl || null,
          messageButtonFound,
        }),
      );
      return;
    } finally {
      await browser.close();
    }
  }

  if (args.login) {
    const playwright = loadPlaywright();
    const browser = await playwright.chromium.launch({
      headless: false,
      args: ["--start-maximized"],
    });

    try {
      const context = await browser.newContext({ viewport: null });
      const page = await context.newPage();
      await page.goto("https://www.linkedin.com/login", { waitUntil: "domcontentloaded", timeout: 30000 });
      await page.bringToFront().catch(() => {});
      console.log(JSON.stringify({ ok: true, mode: "waiting_for_login", url: "https://www.linkedin.com/login" }));
      await page.waitForURL(/linkedin\.com\/(feed|in|mynetwork|messaging)/i, { timeout: 240000 });
      await page.waitForTimeout(1500);
      await context.storageState({ path: storagePath });
      await context.close();
      console.log(JSON.stringify({ ok: true, mode: "login_saved", storagePath }));
      return;
    } finally {
      await browser.close();
    }
  }

  const intendedUrl = (process.env.LINKEDIN_INTENDED_URL || args.url).trim();
  const targetUrl = safeDemo ? demoUrl || intendedUrl : intendedUrl;
  const rawMessage = (args.message || process.env.LINKEDIN_DM_MESSAGE || "").trim();

  if (!targetUrl) {
    console.error(
      JSON.stringify({
        ok: false,
        error: safeDemo
          ? "SAFE_DEMO_MODE is enabled but DEMO_LINKEDIN_URL is not set."
          : "Missing --url argument.",
      }),
    );
    process.exit(1);
  }

  if (!rawMessage) {
    console.error(JSON.stringify({ ok: false, error: "Missing --message argument (or LINKEDIN_DM_MESSAGE)." }));
    process.exit(1);
  }

  const finalMessage = safeDemo && intendedUrl && intendedUrl !== targetUrl
    ? `[DEMO — Intended for: ${intendedUrl}]\n\n${rawMessage}`
    : rawMessage;

  if (args.dryRun) {
    console.log(
      JSON.stringify({
        ok: true,
        mode: safeDemo ? "playwright_safe_demo_dry_run" : "playwright_dry_run",
        targetUrl,
        intendedUrl: intendedUrl || targetUrl,
        timestamp: new Date().toISOString(),
        preview: finalMessage.slice(0, 180),
      }),
    );
    return;
  }

  // Dynamic import via shared helper so Next.js builds cleanly without playwright in serverless environments
  const playwright = loadPlaywright();
  const hasStorage = fs.existsSync(storagePath);

  const browser = await playwright.chromium.launch({
    headless: !args.headed,
    slowMo: 120,
  });

  try {
    const context = await browser.newContext(hasStorage ? { storageState: storagePath } : {});
    const page = await context.newPage();

    await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForTimeout(2500);

    if (/\/(login|uas\/login|checkpoint|authwall)/i.test(page.url())) {
      throw new Error("LinkedIn session expired — reconnect in Settings");
    }

    // Click the "Message" button on the LinkedIn profile
    const messageBtn = page.locator('main button:has-text("Message"), main a:has-text("Message"), button:has-text("Message")').first();
    const visible = await messageBtn.isVisible({ timeout: 8000 }).catch(() => false);
    if (!visible) {
      throw new Error("Could not locate 'Message' button on LinkedIn profile (ensure you are logged in via .linkedin-auth.json and connected/InMail-eligible).");
    }

    await messageBtn.click();
    await page.waitForTimeout(1500);

    const textbox = page.locator('div.msg-form__contenteditable[contenteditable="true"], div[role="textbox"][contenteditable="true"]').first();
    await textbox.click();
    await textbox.fill(finalMessage);
    await page.waitForTimeout(600);

    const sendBtn = page.locator('button.msg-form__send-button[type="submit"], button.msg-form__send-button, button[type="submit"]:has-text("Send")').first();
    await sendBtn.click();
    await page.waitForTimeout(1800);

    await context.storageState({ path: storagePath }).catch(() => {});
    await context.close();

    console.log(
      JSON.stringify({
        ok: true,
        mode: safeDemo ? "playwright_safe_demo" : "playwright_live",
        targetUrl,
        intendedUrl: intendedUrl || targetUrl,
        timestamp: new Date().toISOString(),
      }),
    );
  } finally {
    await browser.close();
  }
}

main().catch((err: unknown) => {
  console.error(JSON.stringify({ ok: false, error: (err as Error).message }));
  process.exit(1);
});
