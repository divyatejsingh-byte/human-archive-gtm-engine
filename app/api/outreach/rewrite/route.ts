import { NextResponse } from "next/server";
import { Type } from "@google/genai";
import { geminiJSON, hasGemini } from "@/lib/gemini";
import { ungroundedFigures } from "@/lib/ground";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SCHEMA = { type: Type.OBJECT, properties: { subject_line: { type: Type.STRING }, email_body: { type: Type.STRING } }, required: ["subject_line", "email_body"] };
const SYSTEM = `You rewrite a cold email for Sortment, following the reviewer's feedback. Plain text, under 110 words, no bullet lists, no emojis, no buzzwords (no 'revolutionize', 'leverage', 'synergy', 'cutting-edge', 'AI-powered', 'streamline', 'unlock').
Keep this four-part structure, one or two sentences each: (1) a hook: a real, recent trigger about THIS firm; (2) a link from that hook to a trend among mid-market firms in their sector, stated as a general pattern and not a claim about the reader; (3) Sortment activates data already in the warehouse without SQL bottlenecks and partner sign-off stays mandatory; (4) a low-friction ask for a 15-minute diagnostic conversation, never a hard demo pitch.
Use ONLY the facts provided. Never add a number, name, date or claim that is not in them. Never name or criticize a competitor. Keep the greeting line and the sender's sign-off exactly as they are.`;

/**
 * Stateless rewrite used by Demo Mode (nothing is read from or written to the database).
 * Body: { companyName, facts: string[], subject, body, feedback }.
 */
export async function POST(req: Request) {
  const { companyName, facts, subject, body, feedback } = (await req.json().catch(() => ({}))) as { companyName?: string; facts?: string[]; subject?: string; body?: string; feedback?: string };
  if (!companyName || !Array.isArray(facts) || typeof subject !== "string" || typeof body !== "string" || !feedback?.trim()) return NextResponse.json({ error: "companyName, facts, subject, body and feedback are required" }, { status: 400 });
  if (!hasGemini()) return NextResponse.json({ error: "Rewriting needs a Gemini key. Add GEMINI_API_KEY, or edit the text by hand." }, { status: 400 });
  const factText = facts.filter((f) => typeof f === "string").slice(0, 30).join("\n");
  const prompt = `Company: ${companyName}\n\nFacts you may use (nothing else):\n${factText}\n\nCurrent subject: ${subject}\nCurrent email:\n${body}\n\nReviewer feedback to apply: ${feedback.slice(0, 500)}\n\nRewrite the email.`;
  try {
    let out = await geminiJSON<{ subject_line: string; email_body: string }>({ system: SYSTEM, prompt, schema: SCHEMA, temperature: 0.5 });
    const ctx = `${factText}\n${body}\n${subject}`;
    let bad = ungroundedFigures(`${out.subject_line} ${out.email_body}`, ctx);
    if (bad.length) {
      out = await geminiJSON<{ subject_line: string; email_body: string }>({ system: SYSTEM, prompt: `${prompt}\n\nYour last attempt used figures that are not in the facts (${bad.join(", ")}). Rewrite without them.`, schema: SCHEMA, temperature: 0.3 });
      bad = ungroundedFigures(`${out.subject_line} ${out.email_body}`, ctx);
      if (bad.length) return NextResponse.json({ error: `The rewrite used figures that are not in the verified facts (${bad.join(", ")}), so it was discarded.` }, { status: 422 });
    }
    return NextResponse.json({ subject: out.subject_line.trim(), body: out.email_body.trim() });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
