import { after } from "next/server";

/**
 * Run work after the HTTP response has been sent.
 * - On Vercel, `after()` keeps the function alive (up to the route's maxDuration) so the job isn't killed when the response returns.
 * - On a long-lived server (next dev / next start) the same call just runs it in the background.
 * - Outside a request (e.g. the local scheduler), `after()` throws, so we fall back to a plain detached promise.
 */
export function runInBackground(job: () => Promise<unknown>) {
  const safe = () => job().catch((e) => console.error("[background] job failed:", e instanceof Error ? e.message : e));
  try {
    after(safe);
  } catch {
    void safe();
  }
}
