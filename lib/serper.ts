import { logCredit } from "./credits";

export const hasSerper = () => !!process.env.SERPER_API_KEY;

export interface SerperResult {
  title: string;
  link: string;
  snippet: string;
  date?: string;
  source?: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Google search via Serper.dev. type "search" -> organic results, "news" -> Google News results.
 * Retries 429/503 with exponential backoff. Each call is logged (provider "serper") for the usage counter.
 */
export async function serperSearch(q: string, opts: { type?: "search" | "news"; num?: number } = {}): Promise<SerperResult[]> {
  const key = process.env.SERPER_API_KEY;
  if (!key) throw new Error("SERPER_API_KEY is not set");
  const { type = "search", num = 10 } = opts;

  for (let attempt = 0; attempt <= 3; attempt++) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 20000);
    try {
      const r = await fetch(`https://google.serper.dev/${type}`, {
        method: "POST",
        headers: { "X-API-KEY": key, "content-type": "application/json" },
        body: JSON.stringify({ q, gl: "us", hl: "en", num }),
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
        await logCredit(type, q.slice(0, 80), false, "serper", num > 10 ? 2 : 1);
        return ((type === "news" ? j.news : j.organic) ?? []).map((x) => ({
          title: x.title,
          link: x.link,
          snippet: x.snippet ?? "",
          date: x.date,
          source: (x as { source?: string }).source,
        }));
      }
    } catch (e) {
      if (attempt === 3 || (e as Error).message.startsWith("Serper HTTP 4")) throw e;
    } finally {
      clearTimeout(t);
    }
    await sleep(Math.min(1000 * 2 ** attempt, 8000) + Math.random() * 400);
  }
  return [];
}
