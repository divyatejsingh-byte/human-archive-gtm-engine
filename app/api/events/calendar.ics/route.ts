import { db, parseJSON } from "@/lib/db";
import { buildIcs, icsTokenOk } from "@/lib/ics";

export const dynamic = "force-dynamic";

/**
 * Live calendar feed (RFC 5545) of every shortlisted and attending event. Subscribe to it in Google Calendar ("From URL") or Outlook
 * ("Subscribe from web"). It is public but needs the secret ?token= (shown by the "Subscribe" button), because calendar apps cannot sign in.
 */
export async function GET(req: Request) {
  if (!icsTokenOk(new URL(req.url).searchParams.get("token"))) return new Response("Not found", { status: 404 });
  const rows = await db.industryEvent.findMany({ where: { status: { in: ["shortlisted", "attending"] } }, orderBy: { startDate: "asc" } });
  const body = buildIcs(
    rows.map((e) => ({
      id: e.id, title: e.title, startDate: e.startDate, endDate: e.endDate, city: e.city, state: e.state, isVirtual: e.isVirtual, organizer: e.organizer,
      registrationUrl: e.registrationUrl, icpFitScore: e.icpFitScore, recommendedPlay: e.recommendedPlay, targetPersonas: e.targetPersonas, status: e.status,
      competitors: parseJSON<string[]>(e.competitorsPresent, []),
    })),
  );
  return new Response(body, { headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": 'inline; filename="sortment-pulse-events.ics"', "cache-control": "private, max-age=600" } });
}
