"use client";

import type { Company, Funnel } from "./page";
import { STAGE_META } from "./Dashboard";
import { FlowIllustration, StepArt } from "./Visuals";
import { geoLabel, headcountText, revenueText, useIcp, type IcpView } from "./icp-context";

const STEPS = [
  { n: "1", title: "Find and score", body: "We scan company websites and news, then score each firm on how well it matches who Sortment wants to reach.", tint: "bg-[#E3D7FF]" },
  { n: "2", title: "Write the email", body: "For every good fit we find the right person to contact and draft a short, personal first email.", tint: "bg-[#C8F2DC]" },
  { n: "3", title: "You approve, then it sends", body: "Nothing goes out until you have read and approved it. Emails to addresses we couldn't verify are blocked.", tint: "bg-[#FFF1A8]" },
];

const TINTS = ["bg-[#E3D7FF]", "bg-[#C8F2DC]", "bg-[#FFF1A8]", "bg-[#FFD8C2]"];

/** The "what counts as a fit" pills, built from the saved ICP so they always match what the app really uses. */
const criteriaList = (icp: IcpView) => [
  `${icp.industries.map((i) => i.label).join(", ") || "Target"} firm`,
  `Based in ${icp.criteria.target_geographies.map(geoLabel).join(" or ")}`,
  headcountText(icp.criteria),
  revenueText(icp.criteria),
];

export default function Landing({ funnel, companies, onOpenDashboard, onAdd, onFilterVertical, onEditIcp }: {
  funnel: Funnel | null;
  companies: Company[];
  onOpenDashboard: (stage?: string) => void;
  onAdd: () => void;
  onFilterVertical: (label: string, keys: string[]) => void;
  onEditIcp: () => void;
}) {
  const icp = useIcp();
  const CRITERIA = criteriaList(icp);
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <div className="mx-auto max-w-6xl px-6">
        {/* Hero */}
        <section className="grid items-center gap-10 pb-10 pt-14 sm:pt-20 lg:grid-cols-[1.1fr_1fr]">
          <div>
          <div className="eyebrow">Sortment Pulse</div>
          <h1 className="mt-4 max-w-3xl text-[42px] font-semibold leading-[1.02] text-ink sm:text-[64px]">
            Find the right firms. Reach them with the right email.
          </h1>
          <p className="mt-6 max-w-2xl text-lg leading-relaxed text-slate-600">
            We find tax, accounting, legal and compliance firms that fit Sortment, work out who to contact, and write the first email. You read and approve every email before it goes out.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button onClick={() => onOpenDashboard()} className="btn-hero px-7 py-3.5 text-base">Open the pipeline →</button>
            <button onClick={onAdd} className="btn-secondary px-6 py-3.5 text-base">+ Add a company</button>
            <button onClick={onEditIcp} className="btn-secondary px-6 py-3.5 text-base" title="Change which companies count as a good fit: size, country, scoring points, job titles and industries">Edit who we target (ICP)</button>
          </div>
          </div>
          <div><FlowIllustration /></div>
        </section>

        {/* Where things stand */}
        <section className="pb-14">
          <div className="frame-glow">
            <div className="rounded-[20px] bg-canvas p-5 sm:p-7">
              <div className="flex items-center gap-2">
                <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-50" /><span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-600" /></span>
                <span className="eyebrow">Where things stand</span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
                {STAGE_META.map((m, i) => {
                  const s = funnel?.stages[i];
                  return (
                    <button key={m.key} onClick={() => onOpenDashboard(m.key)} title={`See the companies that are ${m.short.toLowerCase()}`}
                      className="rounded-2xl border bg-white p-5 text-left transition hover:border-ink">
                      <div className="text-sm font-medium text-slate-600">{m.label}</div>
                      <div className="mt-2 font-display text-5xl font-semibold tracking-[-0.04em] tabular-nums text-ink">{s ? s.reached : "–"}</div>
                      <div className="mt-2 text-xs leading-snug text-meta">{m.hint}</div>
                      <div className={`mt-2 text-xs font-medium ${s && s.delta7 > 0 ? "text-emerald-600" : "text-meta"}`}>{s ? `${s.delta7 > 0 ? "+" : ""}${s.delta7} this week` : ""}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section className="pb-14">
          <div className="eyebrow">How it works</div>
          <h2 className="mt-3 max-w-xl text-[32px] leading-[1.05] sm:text-[40px]">Three steps, and you stay in control.</h2>
          <div className="mt-7 grid gap-4 md:grid-cols-3">
            {STEPS.map((s) => (
              <div key={s.n} className={`rounded-3xl p-7 ${s.tint}`}>
                <StepArt n={Number(s.n) as 1 | 2 | 3} />
                <div className="eyebrow mt-4 !text-ink/60">Step {s.n}</div>
                <h3 className="mt-2 text-2xl leading-tight">{s.title}</h3>
                <p className="mt-3 text-[15px] leading-relaxed text-body">{s.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Who we look for */}
        <section className="pb-16">
          <div className="rounded-[28px] bg-ink p-8 text-white sm:p-10">
            <div className="eyebrow !text-white/60">Who we look for</div>
            <h2 className="mt-3 max-w-xl text-[32px] leading-[1.05] !text-white sm:text-[40px]">Firms that look like this.</h2>
            <div className="mt-6 flex flex-wrap gap-2">
              {CRITERIA.map((c) => <span key={c} className="rounded-full border border-white/25 px-4 py-2 text-[15px] text-white">{c}</span>)}
            </div>
            <p className="mt-4 text-sm text-white/65">Having a data warehouse is a bonus we point out, never a requirement.</p>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {icp.industries.map((v, n) => {
              // Everything on the card comes from the saved ICP and the live lead list, so editing the ICP changes these cards with no code edit.
              const mine = companies.filter((c) => c.vertical === v.key);
              const good = mine.filter((c) => c.stage !== "scraped").length;
              const watched = icp.criteria.legacy_tools_watched;
              const seen = new Map<string, number>();
              for (const c of mine) for (const t of c.detectedTools) { const w = watched.find((x) => x.toLowerCase() === t.toLowerCase()); if (w) seen.set(w, (seen.get(w) ?? 0) + 1); }
              return (
                <div key={v.key} className={`flex flex-col rounded-3xl p-6 ${TINTS[n % TINTS.length]}`}>
                  <h3 className="text-xl">{v.label}</h3>
                  <p className="mt-2 flex-1 text-sm leading-relaxed text-body">{v.blurb || `${v.label} firms that fit your ICP.`}</p>
                  <div className="mt-4 text-sm text-ink"><b>{mine.length}</b> found · <b>{good}</b> good fit</div>
                  {watched.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1" title="Legacy tools watched in your ICP. Highlighted ones were found in this industry's leads.">
                      {watched.slice(0, 8).map((t) => (
                        <span key={t} className={`rounded-full border px-2 py-0.5 text-[11px] ${seen.has(t) ? "border-ink bg-ink text-white" : "border-black/15 text-slate-600"}`}>{t}{seen.has(t) ? ` · ${seen.get(t)}` : ""}</span>
                      ))}
                    </div>
                  )}
                  <button onClick={() => onFilterVertical(v.label, [v.key])} className="mt-3 self-start rounded-full bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-slate-700">Filter Leads →</button>
                </div>
              );
            })}
          </div>
        </section>

        <p className="pb-12 text-center text-xs text-meta">Every email is held for your approval. Nothing is sent on its own.</p>
      </div>
    </div>
  );
}
