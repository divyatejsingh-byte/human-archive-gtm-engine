import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { COOKIE, verifySession } from "@/lib/session";

export async function GET() {
  const email = await verifySession((await cookies()).get(COOKIE)?.value);
  if (!email) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  return NextResponse.json({ email });
}
