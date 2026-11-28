import { NextResponse } from "next/server";
import { geminiJSON, hasGemini } from "@/lib/gemini";
import { getIcp, normalizeCriteria, cleanList } from "@/lib/icp";
import { ASSIST_SCHEMA, ASSIST_SYSTEM, AssistCurrent, buildAssistPrompt, cleanHistory, fallbackAssist, sanitizeAssistOutput } from "@/lib/icp-assist";

export const dynamic = "force-dynamic";

const MAX_MESSAGE = 1200;

/**
 * Turns a plain-English description of the ideal customer into a proposed (never saved) change to the ICP form.
 * Body: { message, history?, current?: { criteria, industries } }. `current` is the form as the user sees it; without it the saved ICP is used.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const message = typeof body?.message === "string" ? body.message.replace(/\s+/g, " ").trim() : "";
  if (!message) return NextResponse.json({ error: "Describe who you want to sell to first." }, { status: 400 });
  if (message.length > MAX_MESSAGE) return NextResponse.json({ error: `Please keep it under ${MAX_MESSAGE} characters.` }, { status: 400 });

  const history = cleanHistory(body?.history);
  const cur = (body?.current ?? null) as Record<string, unknown> | null;
  let current: AssistCurrent;
  if (cur && typeof cur === "object" && cur.criteria) {
    current = { criteria: normalizeCriteria(cur.criteria), industries: cleanList(cur.industries, 50) };
  } else {
    const icp = await getIcp();
    current = { criteria: icp.criteria, industries: icp.target_verticals.filter((v) => v.key !== "other").map((v) => v.label) };
  }
  // Numbers must be traceable to something the user typed in this conversation.
  const userText = [...history.filter((t) => t.role === "user").map((t) => t.text), message].join(" \n ");

  if (!hasGemini()) {
    return NextResponse.json(fallbackAssist(message, current, "Gemini is not set up (no GEMINI_API_KEY), so only simple details such as headcount, revenue, offices and countries are picked up."));
  }
  try {
    const raw = await geminiJSON<unknown>({ system: ASSIST_SYSTEM, prompt: buildAssistPrompt(message, history, current), schema: ASSIST_SCHEMA, temperature: 0.1 });
    return NextResponse.json(sanitizeAssistOutput(raw, current, userText));
  } catch (e) {
    console.error("icp-assist: Gemini failed", e);
    return NextResponse.json(fallbackAssist(message, current, "Gemini could not be reached just now, so only simple details were picked up. Try again in a moment."));
  }
}
