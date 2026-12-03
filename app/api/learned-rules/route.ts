import { NextResponse } from "next/server";
import { z } from "zod";
import { listLearnedRules, toggleLearnedRule } from "@/lib/ha-learning";

export const dynamic = "force-dynamic";

const toggleSchema = z.object({
  id: z.string().min(1),
  active: z.boolean(),
});

export async function GET() {
  const rules = await listLearnedRules(50);
  return NextResponse.json({ rules });
}

export async function PATCH(req: Request) {
  const raw = await req.json().catch(() => ({}));
  const parsed = toggleSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Valid id and active boolean required" }, { status: 400 });
  }
  try {
    const rule = await toggleLearnedRule(parsed.data.id, parsed.data.active);
    const rules = await listLearnedRules(50);
    return NextResponse.json({ ok: true, rule, rules });
  } catch {
    return NextResponse.json({ error: "Learned rule not found" }, { status: 404 });
  }
}
