"use client";

/** Funnel stage labels and a small badge, shared by the pipeline views. */
export const STAGE_META = [
  { key: "scraped", label: "Found", short: "Found", color: "rgb(var(--slate-400))", pill: "pill-neutral", ring: "ring-cobalt", hint: "Companies we found or you added" },
  { key: "qualified", label: "Good fit", short: "Good fit", color: "rgb(var(--indigo-400))", pill: "pill-ok", ring: "ring-cobalt", hint: "Match who we target" },
  { key: "contacted", label: "Contacted", short: "Contacted", color: "rgb(var(--indigo-600))", pill: "pill-brand", ring: "ring-cobalt", hint: "We emailed them" },
  { key: "converted", label: "Won", short: "Won", color: "rgb(var(--emerald-600))", pill: "pill-ok", ring: "ring-cobalt", hint: "Replied, booked a call or said yes" },
] as const;

export function StageBadge({ stage }: { stage: string }) {
  const m = STAGE_META.find((x) => x.key === stage) ?? STAGE_META[0];
  return <span className={`pill ${m.pill}`}>{m.short.toLowerCase()}</span>;
}
