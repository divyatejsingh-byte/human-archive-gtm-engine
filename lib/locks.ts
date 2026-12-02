/**
 * Per-process "one at a time" guard for slow paid jobs (Hunter/Apollo/Gemini). A double click or two tabs would otherwise run the same job twice and
 * spend the credits twice. On a multi-instance deployment this stops same-instance repeats, which covers the double-click case; the slow jobs that
 * must be exactly-once across instances (sending email) use a database claim instead.
 */
const held = new Set<string>();

export async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  if (held.has(key)) throw new Error("This is already running. Wait for it to finish.");
  held.add(key);
  try { return await fn(); } finally { held.delete(key); }
}
