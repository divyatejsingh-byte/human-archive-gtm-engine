import { NextResponse } from "next/server";
import { getAppSettings, updateAppSettings } from "@/lib/ha-settings";
import { settingsUpdateSchema } from "@/lib/ha-validation";

export const dynamic = "force-dynamic";

export async function GET() {
  const settings = await getAppSettings();
  return NextResponse.json({ ok: true, settings });
}

export async function PATCH(req: Request) {
  try {
    const raw = await req.json().catch(() => ({}));
    const parsed = settingsUpdateSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid settings payload" },
        { status: 400 },
      );
    }
    const settings = await updateAppSettings(parsed.data);
    return NextResponse.json({ ok: true, settings });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
}
