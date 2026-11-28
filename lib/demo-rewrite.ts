import type { Company } from "./ui-types";

/**
 * Demo Mode "Rewrite with feedback": local rules over the firm's verified facts. No AI, no network, no database.
 * It can change which verified fact the opening uses, tighten the wording, or add a technology the public sources really name.
 * It never adds a fact that is not already on the firm's record.
 */
export interface DemoRewrite { subject: string; body: string; note: string }

const short = (n: string) => n.replace(/\s*,?\s*\b(LLP|LLC|PLLC|PLC|P\.C\.|PC)\s*$/i, "").trim();
const num = (c: Company) => (c.estimatedLocations && c.estimatedLocations > 1 ? c.estimatedLocations : null);

export function demoRewrite(c: Company, current: { subject: string; body: string }, feedback: string): DemoRewrite {
  const fb = feedback.toLowerCase();
  const name = short(c.name);
  const first = c.contacts[0]?.name?.trim().split(/\s+/)[0];
  const offices = num(c);
  const growth = c.demo?.growth ?? [];
  const notes: string[] = [];

  // Which verified fact opens the email: the next one after the one currently used, unless the feedback asks for offices.
  const used = growth.findIndex((g) => current.body.includes(g.headline.replace(/[.\s]+$/, "")));
  const wantOffices = /office|location|footprint|geograph/.test(fb) && offices;
  const next = growth.length ? growth[(used + 1) % growth.length] : null;
  const hook = wantOffices
    ? `I noticed ${name} serves clients from ${offices} offices.`
    : next ? `I came across this news: "${next.headline.replace(/[.\s]+$/, "")}".` : offices ? `I noticed ${name} serves clients from ${offices} offices.` : `I have been reading about ${name}.`;
  if (wantOffices) notes.push("opened with the verified office count");
  else if (next && /new|recent|other|different|news|hire|merger|combination|opening|hook|opener|opening|tight/.test(fb) || (!wantOffices && next)) notes.push(next ? `opened with a different verified fact: "${next.headline.slice(0, 60)}${next.headline.length > 60 ? "…" : ""}"` : "");

  // Peer sentence: shorter on request; names a technology only when the public sources name it for this firm.
  const tight = /tight|short|brief|concise|trim|cut/.test(fb);
  const toolAsked = (c.detectedTools.find((t) => fb.includes(t.toLowerCase().split(" (")[0])) ?? null);
  const askedUnverified = !toolAsked && /\b(clio|intapp|netdocuments|imanage|salesforce|hubspot|karbon)\b/.exec(fb)?.[1];
  const wantsTool = /tool|tech|stack|system|warehouse|software|platform/.test(fb) || !!toolAsked;
  const tool = toolAsked ?? (wantsTool ? c.detectedTools[0] ?? null : null);
  if (askedUnverified) notes.push(`${askedUnverified[0].toUpperCase()}${askedUnverified.slice(1)} is not named in the verified sources for ${name}, so it was not added`);
  if (wantsTool && !tool && !askedUnverified) notes.push(`no technology is named in public sources for ${name}, so none was added`);
  const toolName = tool?.split(" (")[0];

  const peer = tight
    ? offices ? `With ${offices} offices, client records often sit in separate systems.` : `Client records at mid-market firms often sit in separate systems.`
    : toolName
      ? `Public sources name ${toolName} at ${name}; at firms with ${offices ?? "several"} offices, client records like these often sit in separate systems, which makes cross-practice follow-up slow without a data engineer.`
      : offices
        ? `With ${offices} offices, ${name} is the kind of firm where client and matter records often sit in separate systems, which makes cross-practice follow-up slow without a data engineer.`
        : `Mid-market firms often keep client and matter records in separate systems, which makes cross-practice follow-up slow without a data engineer.`;
  if (tight) notes.push("tightened the wording");
  if (toolName) notes.push(`mentioned ${toolName}, named in public sources`);

  const value = tight
    ? `Sortment uses the data already in your warehouse, with partner sign-off on everything.`
    : `Sortment activates the client data already in your warehouse without SQL bottlenecks, and nothing goes out without partner sign-off.`;
  const cta = /walkthrough|warehouse/.test(fb) ? `Would a 15-minute warehouse walkthrough next week be useful?` : `Would a 15-minute diagnostic conversation next week be useful?`;
  const body = `${first ? `Hi ${first},` : "Hi there,"}\n\n${hook} ${peer}\n\n${value}\n\n${cta}\n\nAlex`;
  const subject = offices ? `${name}: one client view across ${offices} offices` : `${name}: using the client data you already hold`;
  return { subject, body, note: `Rewritten with local rules (no AI): ${notes.filter(Boolean).join("; ") || "recomposed from the verified facts"}.` };
}
