import type { Company } from "./ui-types";

/**
 * A short LinkedIn connection note (LinkedIn allows 300 characters), written only from facts we hold.
 * The app never contacts LinkedIn: the sender copies the note and sends it themselves.
 */
export const LINKEDIN_LIMIT = 300;

const firstName = (c: Company) => {
  const p = c.contacts.find((k) => k.isPrimary) ?? c.contacts[0];
  const f = p?.name?.trim().split(/\s+/)[0];
  return f && /^[A-Za-z'’-]{2,}$/.test(f) ? f : null;
};
const trim = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, "")}…`);

export function composeLinkedInNote(c: Company): string {
  const hi = firstName(c) ? `Hi ${firstName(c)},` : "Hello,";
  const g = c.demo?.growth?.[0];
  const hook = g ? trim(g.headline.replace(/[.]+$/, ""), 120) : c.newsHook ? trim(c.newsHook.replace(/\s*\(https?:[^)]*\)/, "").replace(/^[A-Za-z]{3} \d{4} - /, "").replace(/[.]+$/, ""), 120) : null;
  const where = c.estimatedLocations && c.estimatedLocations > 1 ? `${c.estimatedLocations} offices` : null;
  const opener = hook ? `I read that ${hook}.` : where ? `I've been following ${c.name}'s growth across ${where}.` : `I've been reading about ${c.name}.`;
  const note = `${hi} ${opener} I work on helping multi-office firms use the client data they already hold, with partners staying in control. Would be glad to connect.`;
  return trim(note, LINKEDIN_LIMIT);
}
