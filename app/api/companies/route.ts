import { NextResponse } from "next/server";
import { listCompanies } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ companies: await listCompanies() });
}
