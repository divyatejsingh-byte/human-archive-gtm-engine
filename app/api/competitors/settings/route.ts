import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/competitors";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await getSettings());
}

/** Body: { autoSyncEnabled: boolean } */
export async function PATCH(req: Request) {
  const { autoSyncEnabled } = (await req.json().catch(() => ({}))) as { autoSyncEnabled?: boolean };
  if (typeof autoSyncEnabled !== "boolean") return NextResponse.json({ error: "autoSyncEnabled (boolean) required" }, { status: 400 });
  await getSettings();
  return NextResponse.json(await db.competitorSettings.update({ where: { id: "singleton" }, data: { autoSyncEnabled } }));
}
