import { NextResponse } from "next/server";
import { seedSamples } from "@/lib/seed";

export async function POST() {
  const n = await seedSamples();
  return NextResponse.json({ seeded: n });
}
