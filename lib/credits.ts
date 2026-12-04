import { db } from "./db";

/** UTC calendar day key used for the daily batch cap and the ZeroBounce credit counter. */
export const todayKey = () => new Date().toISOString().slice(0, 10);

export async function logCredit(kind: string, domain: string, mock: boolean, provider = "zerobounce", credits = 1) {
  await db.creditLog.create({ data: { date: todayKey(), provider, kind, credits: mock ? 0 : credits, mock, domain } });
}

/** Serper.dev searches made today (UTC). */
export async function serperToday() {
  const rows = await db.creditLog.findMany({ where: { date: todayKey(), provider: "serper" } });
  return { calls: rows.length, credits: rows.reduce((a, r) => a + r.credits, 0) };
}

export async function creditsToday() {
  const rows = await db.creditLog.findMany({ where: { date: todayKey(), provider: "zerobounce" } });
  const live = rows.filter((r) => !r.mock);
  return {
    date: todayKey(),
    credits: live.reduce((a, r) => a + r.credits, 0),
    liveCalls: live.length,
    mockCalls: rows.length - live.length,
    limit: dailyLimit("ZEROBOUNCE_DAILY_CREDIT_LIMIT", 100),
  };
}

/** A daily cap from the environment. Unset means the built-in default (so a loop can never spend without limit); an explicit 0 turns the cap off. */
export function dailyLimit(name: string, dflt: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return dflt;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : dflt;
}

/** Apollo People Match / Search calls today (every call can spend credits, phone reveals the most). */
export async function assertApolloBudget() {
  const limit = dailyLimit("APOLLO_DAILY_CALL_LIMIT", 60);
  if (!limit) return;
  const used = await db.creditLog.count({ where: { date: todayKey(), provider: "apollo", mock: false } });
  if (used >= limit) throw new Error(`Apollo daily call limit reached (${used}/${limit}). Raise APOLLO_DAILY_CALL_LIMIT if you want more.`);
}

/** Throws before a live ZeroBounce call if the optional daily credit cap is reached. */
export async function assertCreditBudget() {
  const c = await creditsToday();
  if (c.limit && c.credits >= c.limit) throw new Error(`ZeroBounce daily credit limit reached (${c.credits}/${c.limit})`);
}
