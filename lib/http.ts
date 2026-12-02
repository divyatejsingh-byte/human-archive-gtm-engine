/** Small shared helpers for API route handlers: tolerant body parsing, list limits, and error text that never leaks internals. */

/** Parsed JSON body, or {} when it is missing, malformed, `null`, an array or a primitive (so destructuring never throws). */
export async function readBody(req: Request): Promise<Record<string, unknown>> {
  const b = await req.json().catch(() => null);
  return b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : {};
}

/** A list of distinct non-empty strings (max `maxLen` chars each), at most `max` of them. Anything else is dropped. */
export function strList(v: unknown, max: number, maxLen = 200): string[] {
  if (!Array.isArray(v)) return [];
  const out = new Set<string>();
  for (const x of v) {
    if (typeof x !== "string") continue;
    const s = x.trim();
    if (s && s.length <= maxLen) out.add(s);
    if (out.size >= max) break;
  }
  return [...out];
}

/** A trimmed string cut to `max` characters ("" when it is not a string). */
export const str = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");

/**
 * Error text that is safe to show: our own messages pass through, but database/driver errors (which quote queries and file paths) are
 * logged on the server and replaced by `fallback`.
 */
export function publicError(e: unknown, fallback = "Something went wrong. Please try again."): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/prisma|invocation|\bP\d{4}\b|SQLITE|ECONN|at\s+\S+\s+\(|node_modules|\.next[\/]/i.test(msg)) {
    console.error("[api] internal error:", msg);
    return fallback;
  }
  return msg.slice(0, 500);
}
