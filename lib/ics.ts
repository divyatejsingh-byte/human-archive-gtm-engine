import { createHmac, timingSafeEqual } from "crypto";

/** The calendar link needs no sign-in (Google Calendar and Outlook cannot sign in), so it carries a secret token derived from AUTH_SECRET. */
export function icsToken(): string | null {
  // ICS_SECRET (optional) lets the calendar link change on its own: set a new value and the old link stops working, without signing everyone out.
  const s = process.env.ICS_SECRET && process.env.ICS_SECRET.length >= 32 ? process.env.ICS_SECRET : process.env.AUTH_SECRET;
  return s && s.length >= 32 ? createHmac("sha256", s).update("sortment-pulse-events-ics-v1").digest("hex").slice(0, 32) : null;
}
export function icsTokenOk(given: string | null): boolean {
  const t = icsToken();
  if (!t || !given) return false;
  const a = Buffer.from(given), b = Buffer.from(t); // compare BYTES: 32 multi-byte characters have the right length but the wrong byte size, and timingSafeEqual throws on that
  return a.length === b.length && timingSafeEqual(a, b);
}

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n").replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "");
const ymd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, "");
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** RFC 5545: lines are at most 75 octets; continuation lines start with one space. */
export function fold(line: string): string {
  const out: string[] = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const b = Buffer.byteLength(ch);
    if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ""; bytes = 0; }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.join("\r\n ");
}

export interface IcsEvent {
  id: string; title: string; startDate: Date; endDate: Date | null; city: string; state: string; isVirtual: boolean; organizer: string;
  registrationUrl: string; icpFitScore: number; recommendedPlay: string; targetPersonas: string; status: string; competitors: string[];
}

export function buildIcs(events: IcsEvent[], now = new Date()): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Sortment Pulse//Events Calendar//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:Sortment Pulse events", "X-WR-CALDESC:Shortlisted and attending industry events", "REFRESH-INTERVAL;VALUE=DURATION:PT12H", "X-PUBLISHED-TTL:PT12H"];
  for (const e of events) {
    const lastDay = e.endDate && e.endDate.getTime() >= e.startDate.getTime() ? e.endDate : e.startDate;
    const endExclusive = new Date(lastDay.getTime() + 86_400_000); // all-day events end the day after
    const where = e.isVirtual ? "Virtual" : [e.city, e.state].filter(Boolean).join(", ");
    const desc = [
      `Status: ${e.status === "attending" ? "Attending" : "Shortlisted"}`,
      `ICP fit score: ${e.icpFitScore}/100`,
      `Organizer: ${e.organizer}`,
      where && `Where: ${where}`,
      `Register: ${e.registrationUrl}`,
      `Recommended play: ${e.recommendedPlay}`,
      `Target personas: ${e.targetPersonas}`,
      e.competitors.length ? `Competitors named on the page: ${e.competitors.join(", ")}` : "",
    ].filter(Boolean).join("\n");
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.id}@sortment-pulse`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART;VALUE=DATE:${ymd(e.startDate)}`,
      `DTEND;VALUE=DATE:${ymd(endExclusive)}`,
      `SUMMARY:${esc(e.title)}`,
      ...(where ? [`LOCATION:${esc(where)}`] : []),
      `URL:${/^https?:\/\/[^\s\u0000-\u001F\u007F]+$/i.test(e.registrationUrl) ? e.registrationUrl : ""}`,
      `DESCRIPTION:${esc(desc)}`,
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
