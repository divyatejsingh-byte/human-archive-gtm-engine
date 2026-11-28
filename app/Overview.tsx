"use client";
import type { Company } from "@/lib/ui-types";
import { geoLabel, headcountText, revenueText, useIcp } from "./icp-context";
import { STEPS, type StepId } from "./steps";

/** Overview: where things stand and what to do next. Six steps, one line each. No KPI wall. */
export default function Overview({ companies, demo, onStep, onToggleDemo }: { companies: Company[]; demo: boolean; onStep: (s: StepId) => void; onToggleDemo: () => void }) {
  const icp = useIcp();
  const fit = companies.filter((c) => c.shortlistStatus === "shortlisted").length;
  const drafts = companies.filter((c) => c.draft);
  const approved = drafts.filter((c) => c.draft!.humanVerified && !c.draft!.sentAt).length;
  const sent = drafts.filter((c) => c.draft!.sentAt).length;

  const status: Partial<Record<StepId, string>> = {
    icp: `${icp.industries.map((i) => i.label).join(", ") || "No industries yet"} · ${geoLabel(icp.criteria.target_geographies[0] ?? "US")} · ${headcountText(icp.criteria)} · ${revenueText(icp.criteria)}`,
    market: "Sector story, rival weaknesses and the whitespace for Sortment",
    pipeline: companies.length ? `${companies.length} compan${companies.length === 1 ? "y" : "ies"} scored · ${fit} good fit` : "No companies yet",
    outreach: drafts.length ? `${drafts.length} draft${drafts.length === 1 ? "" : "s"} · ${approved} approved · ${sent} sent` : "No drafts yet",
    events: "Conferences, CLEs and webinars ranked P1 to P3",
    partners: "Agencies and integrators that can co-sell Sortment",
  };
  const next: StepId = !companies.length ? "pipeline" : drafts.length && approved + sent < drafts.length ? "outreach" : fit ? "outreach" : "pipeline";

  return (
    <div className="page">
      <div className="eyebrow">Sortment Pulse</div>
      <h1 className="mt-2 max-w-2xl text-[30px] leading-tight">Find the right firms, then reach them with the right email.</h1>
      <p className="page-lead">Work through the six steps in order. Every email is read and approved by you before anything is sent.</p>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button onClick={() => onStep(next)} className="btn-primary px-5 py-2.5 text-sm">Continue with {STEPS.find((s) => s.id === next)!.n && `Step ${STEPS.find((s) => s.id === next)!.n}`}: {STEPS.find((s) => s.id === next)!.label}</button>
        <span className="text-[13px] text-slate-500">{demo ? "Demo Mode: a verified set of real US law firms. No paid service is called." : "Live Mode: your own data and connected services."}</span>
        <button onClick={onToggleDemo} className="text-[13px] text-slate-600 underline">{demo ? "Switch to Live Mode" : "Switch to Demo Mode"}</button>
      </div>

      <ol className="card section divide-y">
        {STEPS.filter((s) => s.n).map((s) => (
          <li key={s.id}>
            <button onClick={() => onStep(s.id)} className="flex w-full items-center gap-4 px-5 py-4 text-left hover:bg-slate-50">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-300 font-mono text-[11px] text-slate-600">{s.n}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14.5px] font-medium text-ink">{s.label}</span>
                <span className="block truncate text-[13px] text-slate-500">{status[s.id]}</span>
              </span>
              <span aria-hidden className="text-slate-400">→</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
