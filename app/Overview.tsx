"use client";
import type { Company } from "@/lib/ui-types";
import { geoLabel, headcountText, revenueText, useIcp } from "./icp-context";
import { STEPS, type StepId } from "./steps";

/** Overview: where things stand and what to do next. Six friendly cards, one per step, each in its own colour. */
export default function Overview({ companies, demo, onStep }: { companies: Company[]; demo: boolean; onStep: (s: StepId) => void }) {
  const icp = useIcp();
  const fit = companies.filter((c) => c.shortlistStatus === "shortlisted").length;
  const drafts = companies.filter((c) => c.draft);
  const approved = drafts.filter((c) => c.draft!.humanVerified && !c.draft!.sentAt).length;
  const sent = drafts.filter((c) => c.draft!.sentAt).length;

  const status: Partial<Record<StepId, string>> = {
    icp: `${icp.industries.map((i) => i.label).join(", ") || "No industries yet"} · ${geoLabel(icp.criteria.target_geographies[0] ?? "US")} · ${headcountText(icp.criteria)} · ${revenueText(icp.criteria)}`,
    market: "What is changing, who else sells here, and your opening",
    pipeline: companies.length ? `${companies.length} compan${companies.length === 1 ? "y" : "ies"} scored · ${fit} good match${fit === 1 ? "" : "es"}` : "No companies yet",
    outreach: drafts.length ? `${drafts.length} email${drafts.length === 1 ? "" : "s"} written · ${approved} approved · ${sent} sent` : "No emails yet",
    events: "Conferences, seminars and webinars, best fits first",
    partners: "Agencies that already serve your customers",
  };
  const next: StepId = !companies.length ? "pipeline" : "outreach";
  const nextStep = STEPS.find((s) => s.id === next)!;

  return (
    <div className="page">
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={() => onStep(next)} className="btn-primary px-6 py-3 text-[15px]">Continue with Step {nextStep.n}: {nextStep.label}</button>
        <span className="text-[13px] text-slate-500">{demo ? "Demo sandbox: verified sample law firms, kept in this browser tab only." : "Live Workspace: your own companies and connected services."}</span>
      </div>

      <ol className="mt-8 grid gap-4 md:grid-cols-2">
        {STEPS.filter((s) => s.n).map((s) => (
          <li key={s.id} data-step={s.id}>
            <button onClick={() => onStep(s.id)} className="card flex h-full w-full items-start gap-4 p-5 text-left transition hover:-translate-y-0.5 hover:shadow-lift">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent font-mono text-[14px] font-semibold text-white">{s.n}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15.5px] font-semibold text-ink">{s.title}</span>
                <span className="mt-0.5 block text-[13px] leading-snug text-slate-500">{status[s.id]}</span>
                <span className="mt-3 inline-block rounded-full bg-tint px-3 py-1 text-[12.5px] font-medium text-accent-text">{s.label} →</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
