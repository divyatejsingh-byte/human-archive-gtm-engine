import { db } from "./db";

/** UTC calendar day key used for the daily batch cap and the Hunter credit counter. */
export const todayKey = () => new Date().toISOString().slice(0, 10);

export async function logCredit(kind: string, domain: string, mock: boolean, provider = "hunter", credits = 1) {
  await db.creditLog.create({ data: { date: todayKey(), provider, kind, credits: mock ? 0 : credits, mock, domain } });
}

/** Serper.dev searches made today (UTC). */
export async function serperToday() {
  const rows = await db.creditLog.findMany({ where: { date: todayKey(), provider: "serper" } });
  return { calls: rows.length, credits: rows.reduce((a, r) => a + r.credits, 0) };
}

export async function creditsToday() {
  const rows = await db.creditLog.findMany({ where: { date: todayKey(), provider: "hunter" } });
  const live = rows.filter((r) => !r.mock);
  return {
    date: todayKey(),
    credits: live.reduce((a, r) => a + r.credits, 0),
    liveCalls: live.length,
    mockCalls: rows.length - live.length,
    limit: Number(process.env.HUNTER_DAILY_CREDIT_LIMIT) || 0, // 0 = no cap
  };
}

/** Throws before a live Hunter call if the optional daily credit cap is reached. */
export async function assertCreditBudget() {
  const c = await creditsToday();
  if (c.limit && c.credits >= c.limit) throw new Error(`Hunter daily credit limit reached (${c.credits}/${c.limit})`);
}
