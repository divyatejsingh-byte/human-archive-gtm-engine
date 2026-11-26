import { Type } from "@google/genai";
import { geminiJSON, hasGemini } from "./gemini";
import { Leadership, Page, PARTNER_TITLES, RawLeadership, validateLeadership } from "./partner-logic";

const SCHEMA = {
  type: Type.OBJECT,
  properties: {
    first_name: { type: Type.STRING }, last_name: { type: Type.STRING }, title: { type: Type.STRING }, name_quote: { type: Type.STRING },
    phone: { type: Type.STRING }, phone_quote: { type: Type.STRING },
  },
  required: ["first_name", "last_name", "title", "name_quote", "phone", "phone_quote"],
};

const SYSTEM = `You read the public pages of an agency's website and report ONE decision-maker and, if shown, a public phone number. Use ONLY text that is on the pages; never guess, infer or complete a name.
- Pick the most senior person NAMED on the pages whose title is one of: ${PARTNER_TITLES.join(", ")} (also accept "Co-Founder", "Founder & CEO" and similar wording that contains one of these). Prefer the order listed.
- first_name and last_name exactly as written. title exactly as written next to the name.
- name_quote: copy, word for word, the short sentence or line from the pages that shows this person's name and title (max 200 characters).
- phone: a phone number written on the pages (the agency's main line or this person's direct line), exactly as written. phone_quote: the line it appears in.
- If nobody qualifies, return empty strings for the name fields. If no phone is shown, return an empty string for phone.`;

/** Gemini reads the leadership/contact pages; the result is kept only if the pages themselves back it (validateLeadership). No Hunter/Apollo calls. */
export async function extractLeadership(pages: Page[], ask: (system: string, prompt: string) => Promise<RawLeadership> = defaultAsk): Promise<Leadership & { used: "gemini" | "text" }> {
  const wanted = ["team", "leadership", "about", "contact", "home"];
  const text = [...pages].sort((a, b) => wanted.indexOf(a.kind) - wanted.indexOf(b.kind)).map((p) => `### [${p.kind}] ${p.url}\n${p.text.slice(0, 5000)}`).join("\n\n").slice(0, 24000);
  if (!hasGemini() && ask === defaultAsk) return { ...validateLeadership(null, pages), used: "text" };
  try {
    const raw = await ask(SYSTEM, text);
    return { ...validateLeadership(raw, pages), used: "gemini" };
  } catch {
    return { ...validateLeadership(null, pages), used: "text" };
  }
}

const defaultAsk = (system: string, prompt: string) => geminiJSON<RawLeadership>({ system, prompt, schema: SCHEMA, temperature: 0 });
