import { autoSyncIfDue } from "./competitors";

const SIX_HOURS = 6 * 60 * 60 * 1000;
const g = globalThis as unknown as { __competitorScheduler?: ReturnType<typeof setInterval> };

/**
 * Lightweight in-process scheduler: checks for competitors past their 5-day window shortly after boot and then every 6 hours.
 * The 5-day rule and the Auto-Sync toggle are enforced inside autoSyncIfDue, so a check is cheap when nothing is due.
 * Disable with COMPETITOR_SCHEDULER=off. For serverless hosts use POST /api/competitors/auto-sync from a cron instead.
 */
export function startCompetitorScheduler() {
  if (g.__competitorScheduler || process.env.COMPETITOR_SCHEDULER === "off") return;
  const tick = () =>
    autoSyncIfDue()
      .then((r) => { if (r.started) console.log(`[competitor-sync] started: ${r.due} competitor(s) due`); })
      .catch((e) => console.error("[competitor-sync] check failed:", (e as Error).message));
  setTimeout(tick, 30_000).unref?.(); // first check shortly after boot
  g.__competitorScheduler = setInterval(tick, SIX_HOURS);
  g.__competitorScheduler.unref?.();
  console.log("[competitor-sync] scheduler started (checks every 6h; 5-day refresh window)");
}
