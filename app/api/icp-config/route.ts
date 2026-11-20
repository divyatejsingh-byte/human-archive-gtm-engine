import { NextResponse } from "next/server";
import { DEFAULT_ICP } from "@/config/icp-rules";
import { getIcp, resetIcp, saveIcp, validateIcp } from "@/lib/icp";

export const dynamic = "force-dynamic";

export async function GET() {
  const { id: _id, ...rules } = await getIcp();
  return NextResponse.json({ config: rules, defaults: DEFAULT_ICP });
}

/** Replace the active ruleset. Validates weights total 100, ids/keys unique, etc. Does NOT re-score; use /api/companies/requalify. */
export async function PUT(req: Request) {
  const body = await req.json().catch(() => null);
  const v = validateIcp(body);
  if (!v.ok) return NextResponse.json({ errors: v.errors }, { status: 400 });
  const { id: _id, ...saved } = await saveIcp(v.value);
  return NextResponse.json({ config: saved });
}

/** Reset to config/icp-rules.ts defaults. */
export async function DELETE() {
  const { id: _id, ...saved } = await resetIcp();
  return NextResponse.json({ config: saved });
}
