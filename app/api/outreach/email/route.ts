import { NextResponse } from "next/server";
import { dispatchEmailForLead } from "@/lib/ha-outreach";
import { serializeLead } from "@/lib/ha-serialize";
import { emailDispatchSchema } from "@/lib/ha-validation";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const raw = await req.json().catch(() => ({}));
    const parsed = emailDispatchSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "leadId is required" }, { status: 400 });
    }
    const body = parsed.data;

    const res = await dispatchEmailForLead(body.leadId, {
      step: body.step,
      customSubject: body.customSubject,
      customBody: body.customBody,
    });

    return NextResponse.json({
      ok: true,
      mode: res.mode,
      safeDemo: res.safeDemo,
      actualTo: res.actualTo,
      intendedFor: res.intendedFor,
      actualSubject: res.actualSubject,
      resendId: res.resendId,
      stepSent: res.stepSent,
      lead: serializeLead(res.lead),
    });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
}
