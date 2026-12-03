import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { dispatchEmailForLead, getDailyOutreachCounts } from "@/lib/ha-outreach";
import { serializeLead } from "@/lib/ha-serialize";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Automated 3-Step Follow-Up Cadence Engine:
 * - Day 0: Initial Email + LinkedIn DM
 * - Day 3: Follow-Up #1 (short bump mentioning deployment payout)
 * - Day 6: Follow-Up #2 (final check-in)
 * - Auto-Stop: Immediately halts on reply (`cadenceStatus === "replied"`) or after Day 6 (`cadenceStep >= 3`).
 * - Enforces daily send caps and staggered delays (600–1200ms) between dispatches.
 */
async function processDueFollowUps(opts: { leadId?: string; forceStep?: 1 | 2 } = {}) {
  const counts = await getDailyOutreachCounts();
  const remaining = counts.emailCap > 0 ? Math.max(0, counts.emailCap - counts.emailsToday) : 25;

  // Single-lead forced step (useful for Safe Demo Mode testing of Day 3 / Day 6 bumps)
  if (opts.leadId && opts.forceStep) {
    const res = await dispatchEmailForLead(opts.leadId, { step: opts.forceStep });
    return {
      processed: 1,
      skipped: 0,
      results: [
        {
          leadId: opts.leadId,
          companyName: res.lead.companyName,
          step: opts.forceStep,
          mode: res.mode,
          actualTo: res.actualTo,
        },
      ],
      lead: serializeLead(res.lead),
    };
  }

  const now = new Date();
  const dueLeads = await db.lead.findMany({
    where: {
      cadenceStatus: "active",
      humanDisqualified: false,
      readinessClass: { not: "DISQUALIFIED" },
      repliedAt: null,
      cadenceStep: { in: [1, 2] },
      nextFollowUpAt: { lte: now },
    },
    orderBy: { nextFollowUpAt: "asc" },
    take: Math.min(remaining, 10),
  });

  const results: { leadId: string; companyName: string; step: number; mode: string; actualTo: string }[] = [];
  let skipped = 0;

  for (let i = 0; i < dueLeads.length; i++) {
    const lead = dueLeads[i];
    const nextFollowUpStep: 1 | 2 = lead.cadenceStep === 1 ? 1 : 2;
    try {
      const res = await dispatchEmailForLead(lead.id, { step: nextFollowUpStep });
      results.push({
        leadId: lead.id,
        companyName: lead.companyName,
        step: nextFollowUpStep,
        mode: res.mode,
        actualTo: res.actualTo,
      });
      // Staggered delay between follow-up sends
      if (i < dueLeads.length - 1) {
        await sleep(600 + Math.floor(Math.random() * 600));
      }
    } catch {
      skipped++;
    }
  }

  return { processed: results.length, skipped, results };
}

export async function GET() {
  const out = await processDueFollowUps();
  return NextResponse.json({ ok: true, ...out });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { leadId?: string; forceStep?: 1 | 2 };
    const out = await processDueFollowUps(body);
    return NextResponse.json({ ok: true, ...out });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
}
