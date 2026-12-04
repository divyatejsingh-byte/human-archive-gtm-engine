"use client";

import type { ReactNode } from "react";
import { LogoMark, Wordmark } from "./Brand";
import type { StepId } from "./steps";

interface PipelineStageCard {
  num: string;
  title: string;
  description: string;
  io: string;
  target: StepId;
  icon: ReactNode;
}

const PROCESS_STEPS: PipelineStageCard[] = [
  {
    num: "01",
    title: "Discover Real Sites",
    description:
      "Search Google Maps & web listings across Delhi NCR, Hyderabad, or any Indian city, deduplicating branches and filtering out retail-only stalls.",
    io: "Industry + City → Verified Sites",
    target: "runner",
    icon: (
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="9" cy="9" r="5.5" />
        <path d="M13.5 13.5L17 17" />
      </svg>
    ),
  },
  {
    num: "02",
    title: "Score & Rank Fit",
    description:
      "Compute separate Business Fit (0–100) and Evidence Confidence scores, separating directly verified facts from worker-hour estimates.",
    io: "Maps + Web → Dual 0–100 Score",
    target: "leads",
    icon: (
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 15.5h12M6.5 15.5V10M10 15.5V6.5M13.5 15.5V12" />
      </svg>
    ),
  },
  {
    num: "03",
    title: "Verify Decision-Makers",
    description:
      "Find founders and site heads on LinkedIn, scrape public website emails, and verify custom domains with free DNS MX checks.",
    io: "LinkedIn + Site + MX → Contacts",
    target: "leads",
    icon: (
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="10" cy="6.8" r="3" />
        <path d="M4.5 16c.8-2.6 2.9-4 5.5-4s4.7 1.4 5.5 4" />
      </svg>
    ),
  },
  {
    num: "04",
    title: "Draft & Send Safely",
    description:
      "Write plain-language Email, LinkedIn DM, WhatsApp, and 30s phone scripts with Day 3 & 6 follow-ups routed safely in Test Mode.",
    io: "8-Asset Kit → Safe Test Dispatch",
    target: "outreach",
    icon: (
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2.5" y="4.5" width="15" height="11" rx="2" />
        <path d="M3.5 6l6.5 4.5L16.5 6" />
      </svg>
    ),
  },
  {
    num: "05",
    title: "Learn & Export Sheet",
    description:
      "Capture team approvals, edits, and rejections into active learning rules for future runs, then export the exact 15-column CSV.",
    io: "Team Edits → Rules + 15-Col CSV",
    target: "verification",
    icon: (
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M10 2.8l6 2.4v4.6c0 3.7-2.6 6.4-6 7.4-3.4-1-6-3.7-6-7.4V5.2l6-2.4z" />
        <path d="M7.5 10l1.8 1.8 3.4-3.4" />
      </svg>
    ),
  },
];

const PROOF_ITEMS = [
  {
    title: "7+ Industries + Custom",
    detail: "Repair, Healthcare Labs, CNC, Energy & more",
  },
  {
    title: "Zero-Credit Email Engine",
    detail: "Website scraper + Serper + Node DNS MX",
  },
  {
    title: "Safe Test Mode Default",
    detail: "Zero accidental outreach to real workshops",
  },
  {
    title: "Exact 15-Column Export",
    detail: "Ready for Google Sheets & BD ops review",
  },
];

const GUARDRAILS = [
  {
    title: "Zero-Hallucination Provenance",
    badge: "Traceable Sources",
    body: "Every business, decision-maker email, and disqualification logs its exact source URL or DNS MX note. When fewer than 50 qualifying sites exist in a city, the shortfall is disclosed honestly instead of fabricating rows.",
  },
  {
    title: "Closed-Loop Team Learning",
    badge: "Adapts Automatically",
    body: "Whenever your team rejects a business type, prefers a specific decision-maker title, or adjusts worker headcount, the engine captures a toggleable rule and applies it to subsequent discovery and scoring runs.",
  },
  {
    title: "Safe Test Mode & Privacy Flags",
    badge: "Built-In Safety",
    body: "Safe Test Mode routes test emails exclusively to your internal team inbox with clear intended-recipient headers, while healthcare and lab leads automatically surface back-office non-patient recording guardrails.",
  },
];

export default function LandingPage({
  onLaunchLive,
  onLaunchDemo,
}: {
  onLaunchLive: (step?: StepId) => void;
  onLaunchDemo: (step?: StepId) => void;
}) {
  return (
    <div className="min-h-screen bg-canvas text-body">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex items-center gap-2.5">
            <LogoMark size={26} />
            <span aria-hidden className="hidden h-5 w-px bg-slate-200 sm:block" />
            <Wordmark showSubtitle className="hidden whitespace-nowrap sm:inline-flex" />
          </div>

          <nav className="flex items-center gap-2 sm:gap-3" aria-label="Landing navigation">
            <a
              href="#process"
              className="hidden rounded-lg px-3 py-1.5 text-[13px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-ink md:inline-block"
            >
              How it works
            </a>
            <button
              type="button"
              onClick={() => onLaunchDemo("leads")}
              className="btn-secondary px-3.5 py-2 text-[13px]"
            >
              Try Sample Data
            </button>
            <button
              type="button"
              onClick={() => onLaunchLive("overview")}
              className="btn-accent px-4 py-2 text-[13px]"
            >
              Open Live Workspace →
            </button>
          </nav>
        </div>
      </header>

      {/* Hero Section */}
      <section className="border-b border-slate-200/80 bg-gradient-to-b from-tint/60 via-canvas to-canvas">
        <div className="mx-auto max-w-6xl px-5 pb-12 pt-12 sm:px-8 sm:pb-14 sm:pt-16">
          <span className="pill pill-step">
            <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-cobalt" />
            Human Archive (YC W26) · Autonomous BD &amp; Partnerships Platform
          </span>

          <h1 className="mt-5 max-w-4xl text-[32px] font-semibold leading-[1.12] tracking-[-0.03em] text-ink sm:text-[46px]">
            Discover skilled workshops, verify decision-makers, and book 1–2 day deployments.
          </h1>

          <p className="mt-4 max-w-2xl text-[15.5px] leading-relaxed text-slate-600 sm:text-[17px]">
            Type any hands-on industry and Indian city. Human Archive GTM Engine finds real multi-worker sites,
            scores deployment fit with traceable evidence, discovers and SMTP-verifies emails via Native Scraper + ZeroBounce, and
            drafts safe multi-channel outreach.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onLaunchLive("runner")}
              className="btn-accent px-5 py-2.5 text-[14px] shadow-sm"
            >
              Start a Live Search →
            </button>
            <button
              type="button"
              onClick={() => onLaunchLive("overview")}
              className="btn-secondary px-5 py-2.5 text-[14px]"
            >
              Open Live Dashboard
            </button>
            <button
              type="button"
              onClick={() => onLaunchDemo("leads")}
              className="btn-tint px-5 py-2.5 text-[14px]"
            >
              Explore 50 Sample Workshops
            </button>
          </div>

          {/* Unified 4-Column Proof Strip */}
          <div className="card mt-11 grid grid-cols-1 divide-y sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
            {PROOF_ITEMS.map((item) => (
              <div key={item.title} className="px-5 py-4">
                <div className="text-[13.5px] font-semibold text-ink">{item.title}</div>
                <div className="mt-0.5 text-[12px] text-slate-500">{item.detail}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5-Step Process Showcase */}
      <section id="process" className="mx-auto max-w-6xl px-5 py-14 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="eyebrow">How It Works</div>
            <h2 className="mt-1 text-[24px] font-semibold tracking-tight text-ink sm:text-[28px]">
              From City &amp; Trade to Booked Deployments in 5 Steps
            </h2>
            <p className="mt-1.5 max-w-2xl text-[14px] text-slate-600">
              Every stage runs transparently with clickable evidence, human checkpoints, and zero fabricated leads.
              Click any step below to jump directly into that stage.
            </p>
          </div>
          <span className="pill pill-brand">5-Stage Autonomous Workflow</span>
        </div>

        {/* Connected 5-Step Flow */}
        <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-5">
          {PROCESS_STEPS.map((step, idx) => (
            <div key={step.num} className="relative flex flex-col">
              <button
                type="button"
                onClick={() => onLaunchLive(step.target)}
                className="card group flex h-full flex-col justify-between p-5 text-left transition hover:-translate-y-0.5 hover:border-cobalt/45 hover:bg-tint/25 hover:shadow-md"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex h-6 items-center rounded-lg bg-cobalt px-2.5 text-[11px] font-semibold tabular-nums text-white">
                      {step.num}
                    </span>
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-tint text-cobalt ring-1 ring-indigo-200/70 transition group-hover:bg-cobalt group-hover:text-white">
                      {step.icon}
                    </span>
                  </div>

                  <h3 className="mt-4 text-[14.5px] font-semibold leading-snug text-ink group-hover:text-cobalt">
                    {step.title}
                  </h3>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-slate-600">
                    {step.description}
                  </p>
                </div>

                <div className="mt-5 space-y-2.5 border-t border-slate-200/80 pt-3">
                  <div className="rounded-lg border border-slate-200/80 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700">
                    {step.io}
                  </div>
                  <div className="flex items-center justify-between text-[11.5px] font-semibold text-cobalt">
                    <span>Jump to stage</span>
                    <span className="transition group-hover:translate-x-0.5">→</span>
                  </div>
                </div>
              </button>

              {idx < PROCESS_STEPS.length - 1 && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-3 top-1/2 z-10 hidden h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-surface text-[11px] font-bold text-cobalt shadow-sm lg:flex"
                >
                  →
                </span>
              )}
            </div>
          ))}
        </div>

        {/* Guardrails / Highlights */}
        <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-3">
          {GUARDRAILS.map((g) => (
            <div key={g.title} className="card p-5">
              <span className="pill pill-ok">{g.badge}</span>
              <h3 className="mt-3 text-[15px] font-semibold text-ink">{g.title}</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-slate-600">{g.body}</p>
            </div>
          ))}
        </div>

        {/* Bottom Deep Forest CTA Banner */}
        <div className="mt-10 flex flex-wrap items-center justify-between gap-6 rounded-2xl bg-cobalt px-7 py-8 text-white shadow-md sm:px-10">
          <div className="max-w-xl">
            <h2 className="text-[22px] font-semibold tracking-tight text-white">
              Ready for the Monday Morning Test?
            </h2>
            <p className="mt-1.5 text-[14px] leading-relaxed text-white/85">
              Launch a live search with your connected Serper &amp; Gemini keys, or explore 50 pre-verified workshops in Sample Data.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onLaunchLive("overview")}
              className="rounded-xl bg-surface px-5 py-2.5 text-[13.5px] font-semibold text-cobalt transition hover:bg-tint active:scale-[0.99]"
            >
              Launch Live Workspace →
            </button>
            <button
              type="button"
              onClick={() => onLaunchDemo("leads")}
              className="rounded-xl border border-white/30 bg-white/10 px-5 py-2.5 text-[13.5px] font-medium text-white transition hover:bg-white/20 active:scale-[0.99]"
            >
              Inspect Sample Data
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
