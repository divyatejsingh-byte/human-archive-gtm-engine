import { GoogleGenAI } from "@google/genai";

export const hasGemini = () => !!process.env.GEMINI_API_KEY;
export const GEMINI_MODEL = () => process.env.GEMINI_MODEL || "gemini-flash-latest";

let client: GoogleGenAI | null = null;
const ai = () => (client ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! }));

/** Structured output: strict responseSchema + JSON mime type. */
export async function geminiJSON<T>(opts: {
  system: string;
  prompt: string;
  schema: Record<string, unknown>;
  temperature?: number;
}): Promise<T> {
  const res = await ai().models.generateContent({
    model: GEMINI_MODEL(),
    contents: opts.prompt,
    config: {
      systemInstruction: opts.system,
      responseMimeType: "application/json",
      responseSchema: opts.schema as never,
      temperature: opts.temperature ?? 0.4,
    },
  });
  const text = res.text;
  if (!text) throw new Error("Gemini returned an empty response");
  return JSON.parse(text) as T;
}
