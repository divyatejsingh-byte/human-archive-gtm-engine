import { Type } from "@google/genai";
import { db, parseJSON } from "./db";
import { geminiJSON, hasGemini } from "./gemini";
import { getIcp } from "./icp";
import { ungroundedFigures } from "./ground";
import { PARTNER_TYPE_LABEL, PartnerType, scrubCompetitorNames } from "./partner-logic";

const SCHEMA = {
  type: Type.OBJECT,
  properties: { subject_line: { type: Type.STRING }, email_body: { type: Type.STRING } },
  required: ["subject_line", "email_body"],
};

const SYSTEM = `You write a short partnership email from Sortment to a US agency or consultancy. Sortment is an AI-native lifecycle marketing and customer data platform. It sits on top of the data a client already has, including a cloud data warehouse such as Snowflake, BigQuery or Databricks, with zero migration, and AI agents let marketers activate that data without waiting on SQL.
This is a CO-SELL / PARTNER email, NOT a sales pitch to a buyer. The idea to convey: the agency's existing clients (accounting, tax, legal or advisory firms) can activate their warehouse data through Sortment without a SQL bottleneck, and the agency grows its own managed-services and implementation retainer by setting it up.
Rules: plain text, under 110 words in the body, conversational, one specific idea, a soft single-question CTA (for example a short intro call). NO buzzwords ('revolutionize', 'leverage', 'synergy', 'cutting-edge', 'AI-powered', 'streamline', 'unlock'), no bullet lists, no emojis, no fake familiarity, no claims of results or customers you cannot support. Only mention facts present in the provided evidence. Do NOT include any number that is not in the evidence. NEVER name, compare against or criticize any other platform or competitor (do not name HubSpot, Salesforce or any marketing platform). Start with the greeting given. Sign off with the sender name only.`;

export const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

export async function draftPartnerEmail(partnerId: string, feedback?: string): Promise<{ mode: "gemini"; subject: string; body: string }> {
  if (!hasGemini()) throw new Error("Drafting a partner email needs GEMINI_API_KEY. No template email is written, because it would not be based on this agency's own evidence.");
  const p = await db.channelPartner.findUniqueOrThrow({ where: { id: partnerId } });
  const icp = await getIcp();
  const served = parseJSON<string[]>(p.servedVerticals, []).map((k) => icp.target_verticals.find((v) => v.key === k)?.label ?? k);
  const eco = parseJSON<string[]>(p.techEcosystems, []);
  const first = p.pocName?.trim().split(/\s+/)[0];
  const greeting = first ? `Hi ${first},` : "Hi there,";
  const sender = process.env.SENDER_NAME || "Alex";

  const evidence = [
    `Agency: ${p.name} (${p.domain})`,
    `Type: ${PARTNER_TYPE_LABEL[p.partnerType as PartnerType] ?? p.partnerType}`,
    served.length ? `Serves these industries (from its own site): ${served.join(", ")}` : "",
    eco.length ? `Ecosystems named on its site: ${eco.join(", ")}` : "",
    p.estimatedHeadcount ? `Team size: about ${p.estimatedHeadcount}` : "",
    p.city && p.state ? `Based in ${p.city}, ${p.state}` : "",
    p.pocTitle ? `Recipient title: ${p.pocTitle}` : "",
  ].filter(Boolean).join("\n");
  const prompt = `Greeting to use: "${greeting}"\nSender name: ${sender}\n\nEvidence (the only facts you may use):\n${evidence}${feedback ? `\n\nReviewer feedback to apply: ${feedback}` : ""}`;
  const competitors = await db.competitor.findMany({ select: { name: true, domain: true } });
  const clean = (d: { subject_line: string; email_body: string }) => ({ subject: scrubCompetitorNames(d.subject_line, competitors).trim(), body: scrubCompetitorNames(d.email_body, competitors).trim() });

  let d = await geminiJSON<{ subject_line: string; email_body: string }>({ system: SYSTEM, prompt, schema: SCHEMA, temperature: 0.7 });
  if (wordCount(d.email_body) >= 120) d = await geminiJSON({ system: SYSTEM, prompt: `${prompt}\n\nYour previous body was ${wordCount(d.email_body)} words. Rewrite under 100 words.`, schema: SCHEMA, temperature: 0.5 });
  // Every figure must exist in the evidence; otherwise rewrite once, then refuse (same rule as the direct emails).
  let out = clean(d);
  let bad = ungroundedFigures(`${out.subject} ${out.body}`, evidence);
  if (bad.length) {
    d = await geminiJSON({ system: SYSTEM, prompt: `${prompt}\n\nYour previous draft used figures not in the evidence (${bad.join(", ")}). Rewrite WITHOUT any figure that is not in the evidence.`, schema: SCHEMA, temperature: 0.4 });
    out = clean(d);
    bad = ungroundedFigures(`${out.subject} ${out.body}`, evidence);
    if (bad.length) throw new Error(`Draft rejected: it contained figures not found in the evidence (${bad.join(", ")}). Nothing was saved.`);
  }
  if (!out.body.startsWith(greeting.slice(0, 3))) out.body = `${greeting}\n\n${out.body}`;
  await db.channelPartner.update({
    where: { id: p.id },
    // A new draft always needs a fresh human approval.
    data: { draftSubject: out.subject, draftBody: out.body, ...(p.status === "approved_to_send" ? { status: "qualified", approvedAt: null } : {}) },
  });
  return { mode: "gemini", subject: out.subject, body: out.body };
}
