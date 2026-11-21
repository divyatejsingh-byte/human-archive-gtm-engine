import { NextResponse } from "next/server";
import { seedSamples } from "@/lib/seed";
import { strictMode } from "@/lib/strict";

export async function POST() {
  if (strictMode()) return NextResponse.json({ error: "Real-data mode: sample companies are fictional and are disabled." }, { status: 403 });
  const n = await seedSamples();
  return NextResponse.json({ seeded: n });
}
