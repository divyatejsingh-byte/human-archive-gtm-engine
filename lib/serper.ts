import { logCredit } from "./credits";
import { logApiRequest } from "./ha-telemetry";

export const hasSerper = () => !!process.env.SERPER_API_KEY;

export interface SerperResult {
  title: string;
  link: string;
  snippet: string;
  date?: string;
  source?: string;
}

export interface SerperPlace {
  position?: number;
  title: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  rating?: number;
  ratingCount?: number;
  category?: string;
  phoneNumber?: string;
  website?: string;
  cid?: string;
  placeId?: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Google Organic / News search via Serper.dev (defaults to India `gl: "in"` for Human Archive).
 */
export async function serperSearch(
  q: string,
  opts: { type?: "search" | "news"; num?: number; gl?: string } = {},
): Promise<SerperResult[]> {
  const key = process.env.SERPER_API_KEY;
  if (!key) {
    await logApiRequest({ provider: "serper", operation: opts.type ?? "search", status: "failed", durationMs: 0, errorMessage: "SERPER_API_KEY is not set" });
    throw new Error("SERPER_API_KEY is not set");
  }
  const { type = "search", num = 10, gl = "in" } = opts;
  const t0 = Date.now();
  let retries = 0;

  for (let attempt = 0; attempt <= 3; attempt++) {
    retries = attempt;
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 20000);
    try {
      const r = await fetch(`https://google.serper.dev/${type}`, {
        method: "POST",
        headers: { "X-API-KEY": key, "content-type": "application/json" },
        body: JSON.stringify({ q, gl, hl: "en", num }),
        signal: ctl.signal,
      });
      if (r.status === 429 || r.status === 503) {
        if (attempt === 3) throw new Error(`Serper HTTP ${r.status}`);
      } else if (!r.ok) {
        throw new Error(`Serper HTTP ${r.status}${r.status === 401 || r.status === 403 ? " (check SERPER_API_KEY)" : ""}`);
      } else {
        const j = (await r.json()) as {
          organic?: { title: string; link: string; snippet?: string; date?: string }[];
          news?: { title: string; link: string; snippet?: string; date?: string; source?: string }[];
        };
        const credits = num > 10 ? 2 : 1;
        await logCredit(type, q.slice(0, 80), false, "serper", credits).catch(() => {});
        await logApiRequest({
          provider: "serper",
          operation: type,
          status: "success",
          retries: attempt,
          durationMs: Date.now() - t0,
          creditsUsed: credits,
        });
        return ((type === "news" ? j.news : j.organic) ?? []).map((x) => ({
          title: x.title,
          link: x.link,
          snippet: x.snippet ?? "",
          date: x.date,
          source: (x as { source?: string }).source,
        }));
      }
    } catch (e) {
      if (attempt === 3 || (e as Error).message.startsWith("Serper HTTP 4")) {
        await logApiRequest({
          provider: "serper",
          operation: type,
          status: "failed",
          retries: attempt,
          durationMs: Date.now() - t0,
          creditsUsed: 0,
          errorMessage: e,
        });
        throw e;
      }
    } finally {
      clearTimeout(t);
    }
    await sleep(Math.min(1000 * 2 ** attempt, 8000) + Math.random() * 400);
  }
  await logApiRequest({ provider: "serper", operation: type, status: "failed", retries, durationMs: Date.now() - t0, errorMessage: "Exhausted retries" });
  return [];
}

/**
 * Google Maps Places search via Serper.dev (`https://google.serper.dev/places`).
 * Returns grounded local businesses with real addresses, ratings, review counts, phone numbers, websites, and Maps CIDs.
 */
export async function serperPlaces(
  q: string,
  opts: { num?: number; gl?: string; page?: number } = {},
): Promise<SerperPlace[]> {
  const key = process.env.SERPER_API_KEY;
  if (!key) {
    await logApiRequest({ provider: "serper", operation: "places", status: "failed", durationMs: 0, errorMessage: "SERPER_API_KEY is not set" });
    throw new Error("SERPER_API_KEY is not set");
  }
  const { num = 20, gl = "in", page = 1 } = opts;
  const t0 = Date.now();
  let retries = 0;

  for (let attempt = 0; attempt <= 2; attempt++) {
    retries = attempt;
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 20000);
    try {
      const r = await fetch("https://google.serper.dev/places", {
        method: "POST",
        headers: { "X-API-KEY": key, "content-type": "application/json" },
        body: JSON.stringify({ q, gl, hl: "en", num, page }),
        signal: ctl.signal,
      });
      if (r.status === 429 || r.status === 503) {
        if (attempt === 2) throw new Error(`Serper Places HTTP ${r.status}`);
      } else if (!r.ok) {
        throw new Error(`Serper Places HTTP ${r.status}`);
      } else {
        const j = (await r.json()) as { places?: SerperPlace[] };
        await logCredit("places", q.slice(0, 80), false, "serper", 1).catch(() => {});
        await logApiRequest({ provider: "serper", operation: "places", status: "success", retries: attempt, durationMs: Date.now() - t0, creditsUsed: 1 });
        return j.places ?? [];
      }
    } catch (e) {
      if (attempt === 2 || (e as Error).message.startsWith("Serper Places HTTP 4")) {
        await logApiRequest({ provider: "serper", operation: "places", status: "failed", retries: attempt, durationMs: Date.now() - t0, errorMessage: e });
        throw e;
      }
    } finally {
      clearTimeout(t);
    }
    await sleep(800 * (attempt + 1));
  }
  await logApiRequest({ provider: "serper", operation: "places", status: "failed", retries, durationMs: Date.now() - t0, errorMessage: "Exhausted retries" });
  return [];
}
