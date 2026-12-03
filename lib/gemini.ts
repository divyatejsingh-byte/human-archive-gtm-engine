import { GoogleGenAI } from "@google/genai";
import { logApiRequest } from "./ha-telemetry";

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
  operation?: string;
  runId?: string;
}): Promise<T> {
  const t0 = Date.now();
  try {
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
    const parsed = JSON.parse(text) as T;
    await logApiRequest({
      runId: opts.runId,
      provider: "gemini",
      operation: opts.operation || "structured-json",
      status: "success",
      durationMs: Date.now() - t0,
      creditsUsed: 1,
    });
    return parsed;
  } catch (err) {
    await logApiRequest({
      runId: opts.runId,
      provider: "gemini",
      operation: opts.operation || "structured-json",
      status: "failed",
      durationMs: Date.now() - t0,
      creditsUsed: 0,
      errorMessage: err,
    });
    throw err;
  }
}

export interface GroundedSource { title: string; uri: string }
export interface GroundedAnswer {
  text: string;
  sources: GroundedSource[];
  /** Answer fragments Google marked as backed by search results, with the indexes (into `sources`) that back them. */
  supports: { text: string; sourceIdx: number[] }[];
}

/**
 * Gemini with Google Search grounding. Structured output can't be combined with the search tool, so the answer is free text
 * and the caller must verify it against `supports` (never trust ungrounded text).
 */
export async function geminiGrounded(opts: { system: string; prompt: string }): Promise<GroundedAnswer> {
  const res = await ai().models.generateContent({
    model: GEMINI_MODEL(),
    contents: opts.prompt,
    config: { systemInstruction: opts.system, tools: [{ googleSearch: {} }], temperature: 0 },
  });
  const gm = res.candidates?.[0]?.groundingMetadata;
  const sources = (gm?.groundingChunks ?? []).map((c) => ({ title: c.web?.title ?? "", uri: c.web?.uri ?? "" }));
  const supports = (gm?.groundingSupports ?? []).map((s) => ({ text: s.segment?.text ?? "", sourceIdx: s.groundingChunkIndices ?? [] }));
  return { text: res.text ?? "", sources, supports };
}
