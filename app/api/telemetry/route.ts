import { NextResponse } from "next/server";
import { getApiUsageReport } from "@/lib/ha-telemetry";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const runId = searchParams.get("runId") || undefined;
    const report = await getApiUsageReport(runId);
    return NextResponse.json(report);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
