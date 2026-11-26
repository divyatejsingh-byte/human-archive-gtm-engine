"use client";

import type { Company, Funnel } from "./page";
import { STAGE_META } from "./Dashboard";
import { FlowIllustration, StepArt } from "./Visuals";
import { geoLabel, headcountText, revenueText, useIcp, type IcpView } from "./icp-context";

export type LandingTarget = "dashboard" | "workbench" | "competitors" | "events" | "partners" | "config";

const STEPS = [
  { n: "1", title: "Discover and score", body: "One click finds new firms with Hunter, Google and Gemini search, skips every company we already know, reads each firm's own website, and scores it on your editable ICP.", tint: "bg-[#E3D7FF]" },
  { n: "2", title: "Reach the right person", body: "For every good fit we find a verified decision-maker and draft a short, personal first email, using news, competitor gaps and the events that firm attends as the hook.", tint: "bg-[#C8F2DC]" },
  { n: "3", title: "You approve, then it sends", body: "Nothing goes out until you have read and approved it. Emails to addresses we couldn't verify are blocked.", tint: "bg-[#FFF1A8]" },
];

const TINTS = ["bg-[#E3D7FF]", "bg-[#C8F2DC]", "bg-[#FFF1A8]", "bg-[#FFD8C2]"];

/** What the app can do today. Each card opens the page where you do it. */
const FEATURES: { eyebrow: string; title: string; body: string; points: string[]; cta: string; go: LandingTarget }[] = [
  {
    eyebrow: "Lead discovery engine",
    title: "Find 10 new companies in one click",
    body: "Searches Hunter Discover (free), Google through Serper and Gemini with Google Search grounding, then keeps only firms you have never seen.",
    points: ["Same brand counts once (kpmg.com and kpmg.ca)", "Your exclusion list is applied before any scan", "Each search is run once, so no credit is paid twice"],
    cta: "Open the pipeline",
    go: "dashboard",
  },
  {
    eyebrow: "ICP & Matrix Config",
    title: "Your ICP, fully editable and live",
    body: "Eight scoring criteria with weights you set, plus headcount and revenue bounds, industries, watched legacy tools and exclusions.",
    points: ["Search, scoring and contact lookup read it on every run", "Re-run qualification on every scraped lead instantly", "Reset to the Sortment default any time"],
    cta: "Edit the ICP",
    go: "config",
  },
  {
    eyebrow: "Events Calendar",
    title: "Conferences and summits, auto-synced",
    body: "Upcoming US events for each of your industries, found with Gemini and Google Search. In-person events come first, each with its own real event page.",
    points: ["Live calendar feed for Google Calendar and Outlook", "Shortlist, attend or dismiss, and see competitors named on the page", "Seed pre-event outbound to the firms attending in one click"],
    cta: "Open the Events Calendar",
    go: "events",
  },
  {
    eyebrow: "Channel partners",
    title: "Agencies that can co-sell Sortment",
    body: "Finds US marketing agencies, RevOps and MarTech consultancies, data warehouse partners and fractional CMOs already serving your ICP industries, and scores each one from its own website.",
    points: ["Decision-maker name and title read from the agency's own site, no credits spent", "Get Email & Phone on click: Hunter first, Apollo automatically when Hunter runs out", "A co-sell email you approve before it goes out"],
    cta: "Open Channel Partners",
    go: "partners",
  },
  {
    eyebrow: "Competitor intelligence",
    title: "Top 10 competitors and the gaps they leave",
    body: "Scrapes each competitor's site and reviews, then synthesizes the market whitespace across all of them to shape the angle of your emails.",
    points: ["Strengths, weaknesses and review friction per competitor", "Industry searches from the opportunity map", "Refreshed on a 5-day rule"],
    cta: "See the competitors",
    go: "competitors",
  },
  {
    eyebrow: "Outreach workbench",
    title: "You stay in the loop on every email",
    body: "Review each draft next to the evidence behind it, edit it, and approve it. Nothing is sent on its own.",
    points: ["Unverified addresses are blocked", "Every figure in a draft is checked against its source", "Approve and send now, or send later"],
    cta: "Open Review & Send",
    go: "workbench",
  },
];

/** The "what counts as a fit" pills, built from the saved ICP so they always match what the app really uses. */
const criteriaList = (icp: IcpView) => [
  `${icp.industries.map((i) => i.label).join(", ") || "Target"} firm`,
  `Based in ${icp.criteria.target_geographies.map(geoLabel).join(" or ")}`,
  headcountText(icp.criteria),
  revenueText(icp.criteria),
];

export default function Landing({ funnel, companies, onOpenDashboard, onAdd, onFilterVertical, onEditIcp, onNavigate }: {
  funnel: Funnel | null;
  companies: Company[];
  onOpenDashboard: (stage?: string) => void;
  onAdd: () => void;
  onFilterVertical: (label: string, keys: string[]) => void;
  onEditIcp: () => void;
  onNavigate: (t: LandingTarget) => void;
}) {
  const icp = useIcp();
  const CRITERIA = criteriaList(icp);
  const k = icp.criteria;
  // Capability numbers come from the saved ICP, so they change when you edit it.
  const METRICS: [string, string][] = [
    [String(icp.industries.length), icp.industries.length === 1 ? "target industry" : "target industries"],
    [String(icp.scoringCriteria ?? "–"), "scoring criteria"],
    [icp.threshold != null ? String(icp.threshold) : "–", "fit score to qualify"],
    [String(k.legacy_tools_watched.length), "legacy tools watched"],
    [String(k.excluded_domains.length + k.excluded_keywords.length), "exclusion rules"],
  ];
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        {/* Hero */}
        <section className="grid items-center gap-10 pb-10 pt-12 sm:pt-16 lg:grid-cols-[1.1fr_1fr]">
          <div className="min-w-0">
            <div className="eyebrow">Sortment Pulse</div>
            <h1 className="mt-4 max-w-3xl text-[38px] font-semibold leading-[1.04] text-ink sm:text-[56px] lg:text-[60px]">
              Find the right firms. Reach them with the right email.
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-slate-600">
              Sortment Pulse finds the firms that fit your ICP, tracks the events they go to and the competitors they could switch to, works out who to contact, and writes the first email. You read and approve every email before it goes out.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button onClick={() => onOpenDashboard()} className="btn-hero px-7 py-3.5 text-base">Open the pipeline →</button>
              <button onClick={onAdd} className="btn-secondary px-6 py-3.5 text-base">+ Add a company</button>
              <button onClick={onEditIcp} className="btn-secondary px-6 py-3.5 text-base" title="Change which companies count as a good fit: size, country, scoring points, job titles and industries">Edit who we target (ICP)</button>
            </div>
          </div>
          <div className="min-w-0"><FlowIllustration /></div>
        </section>

        {/* Where things stand */}
        <section className="pb-12">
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
                      className="flex flex-col items-start rounded-2xl border bg-white p-5 text-left transition hover:border-ink">
                      <div className="text-sm font-medium text-slate-600">{m.label}</div>
                      <div className="mt-2 font-display text-5xl font-semibold tracking-[-0.04em] tabular-nums text-ink">{s ? s.reached : "–"}</div>
                      <div className="mt-2 text-xs leading-snug text-meta">{m.hint}</div>
                      <div className={`mt-auto pt-2 text-xs font-medium ${s && s.delta7 > 0 ? "text-emerald-600" : "text-meta"}`}>{s ? `${s.delta7 > 0 ? "+" : ""}${s.delta7} this week` : ""}</div>
                    </button>
                  );
                })}
              </div>
              <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t pt-4 sm:grid-cols-3 lg:grid-cols-5">
                {METRICS.map(([n, label]) => (
                  <div key={label} className="min-w-0">
                    <div className="font-display text-2xl font-semibold tabular-nums text-ink">{n}</div>
                    <div className="text-xs leading-snug text-meta">{label}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* What is inside */}
        <section className="pb-14">
          <div className="eyebrow">What&apos;s inside</div>
          <h2 className="mt-3 max-w-2xl text-[30px] leading-[1.08] sm:text-[40px]">Everything from first search to approved email, in one place.</h2>
          <div className="mt-7 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f, n) => (
              <div key={f.title} className={`flex flex-col rounded-3xl p-6 ${TINTS[n % TINTS.length]}`}>
                <div className="eyebrow !text-ink/60">{f.eyebrow}</div>
                <h3 className="mt-2 text-xl leading-tight">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-body">{f.body}</p>
                <ul className="mt-3 flex-1 space-y-1.5 text-sm text-body">
                  {f.points.map((p) => (
                    <li key={p} className="flex gap-2"><span aria-hidden className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-ink/60" /><span className="min-w-0">{p}</span></li>
                  ))}
                </ul>
                <button onClick={() => onNavigate(f.go)} className="mt-5 self-start rounded-full bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-slate-700">{f.cta} →</button>
              </div>
            ))}
            <div className="flex flex-col rounded-3xl border bg-white p-6">
              <div className="eyebrow">Real data only</div>
              <h3 className="mt-2 text-xl leading-tight">No made-up numbers</h3>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-body">Every headcount, revenue and event must come with a quoted source. If nothing backs a figure, it stays &quot;unknown&quot; instead of being guessed, and each Google-found figure carries a Google-grounded badge.</p>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section className="pb-14">
          <div className="eyebrow">How it works</div>
          <h2 className="mt-3 max-w-xl text-[30px] leading-[1.08] sm:text-[40px]">Three steps, and you stay in control.</h2>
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
          <p className="mt-4 text-sm text-meta">In the background: the daily scan queue works through waiting sites one at a time, competitors refresh every 5 days, and events re-sync weekly, one industry per call.</p>
        </section>

        {/* Who we look for */}
        <section className="pb-16">
          <div className="rounded-[28px] bg-ink p-6 text-white sm:p-10">
            <div className="eyebrow !text-white/60">Who we look for</div>
            <h2 className="mt-3 max-w-xl text-[30px] leading-[1.08] !text-white sm:text-[40px]">Firms that look like this.</h2>
            <div className="mt-6 flex flex-wrap gap-2">
              {CRITERIA.map((c) => <span key={c} className="max-w-full rounded-full border border-white/25 px-4 py-2 text-[15px] leading-snug text-white">{c}</span>)}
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
