// Runs once when the Next.js server boots (Node runtime only).
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startCompetitorScheduler } = await import("./lib/competitor-scheduler");
    startCompetitorScheduler();
  }
}
