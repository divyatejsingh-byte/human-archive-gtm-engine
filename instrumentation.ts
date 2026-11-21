// Runs once when the Next.js server boots (Node runtime only).
export async function register() {
  // On Vercel there is no long-lived process, so the 6-hourly in-process scheduler is pointless; Vercel Cron (vercel.json) calls the sync endpoints instead.
  if (process.env.NEXT_RUNTIME === "nodejs" && !process.env.VERCEL) {
    const { startCompetitorScheduler } = await import("./lib/competitor-scheduler");
    startCompetitorScheduler();
  }
}
