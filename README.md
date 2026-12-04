# Human Archive GTM Engine

> **Autonomous BD & Partnerships Platform**

An industry-agnostic, enterprise-grade Business Development Operations Platform for **Human Archive (YC W26)** to discover, evaluate, verify, and contact hands-on workshops, labs, factories, and service centres across India (defaulting to **Delhi NCR** and **Hyderabad**) for 1–2 day paid egocentric video deployments.

Built with **Next.js 15 (App Router)**, **TypeScript**, **Tailwind CSS**, **Prisma**, **Zod**, **Serper (Google Maps + Web Search + IndiaMART)**, **ZeroBounce v2**, **Gemini Structured Outputs**, **Resend**, and **Playwright**.

---

## 3-Step Local Setup

```bash
# 1. Install dependencies & initialize the local SQLite database
npm install && npm run setup

# 2. Copy the environment template (zero real API keys committed)
cp .env.example .env

# 3. Run the development server (or build & start)
npm run dev
```

Open **[http://localhost:3000](http://localhost:3000)**.

---

## Platform Architecture (9 Enterprise SaaS Modules)

1. **Overview (`01`):** Command centre showing last agent run, quick-run CTA, `READY NOW` deployment opportunities, verification/privacy alerts, pending follow-ups, and live pipeline snapshot.
2. **Run Agent (`02`):** Industry-agnostic guided configuration across all 7 supported industries (*Healthcare and Pharmacy*, *Repair and Servicing*, *Scientific Labs*, *Deep Tech*, *Industrial Manufacturing*, *Construction and Hardware*, *Energy and Utilities*) + any custom industry, optional sub-industry focus, Indian cities, worker floor, size preference, and readiness preference.
3. **Lead Intelligence (`03`):**
   - **Dual Scoring:** Separate **Business Fit Score (0–100)** (`Hands-On Task Richness 35`, `Site Scale & Worker Density 30`, `Decision Speed 20`, `Contact Verifiability 15`) and **Evidence Confidence Score (0–100)** (`High` / `Medium` / `Low`).
   - **Deployment Readiness Intelligence Engine:** Independent readiness score & classification (`READY NOW`, `HIGH POTENTIAL – NEEDS CONVERSATION`, `LONG APPROVAL CYCLE`, `LOW PRIORITY`, `DISQUALIFIED`).
   - **Configurable Economics:** Illustrative worker-hour & payout modeling (`assumedHoursPerDay`, `assumedDeploymentDays`, `eligibleWorkerRatio`, `illustrativePayoutPerHourINR`) clearly labelled as estimates.
   - **Exact 15-Column Table & CSV / Google Sheets Export:** `Rank`, `Company name + website`, `Type of business`, `City and number of sites`, `Approx. number of hands-on workers`, `Hands-on work we could record`, `Why this company`, `Person to contact`, `Backup contact`, `Source`, `First channel`, `Opening email / DM`, `Priority`, `Checked by you`, `Edited by hand`. Discloses any `<50` shortfall honestly without fabricating rows.
   - **20-Section Lead Detail & Evidence Panel:** Clicking any company opens traceable source links, branch intelligence, value proposition + 3 objections/responses, outreach history, and HITL audit diff.
   - **Filtered Out Audit Drawer:** Retains disqualified retail-only, tiny kiosk, aggregator, and unverified listings with explicit rejection reasons.
4. **Outreach Centre (`04`):** Personalised 8-asset outreach kits per lead (Subject, ~5-line Email, LinkedIn Connect Note, LinkedIn DM, 3-line WhatsApp `wa.me` Safe Launcher, 30s Phone Script, Day 3 / Day 6 follow-ups, Meeting Request) with Safe Demo Mode routing, duplicate-send protection, and daily caps.
5. **Follow-up Manager (`05`):** Automated Day 0 → Day 3 → Day 6 cadence with batch runner and 7-outcome **Simulate Reply & Auto-Stop** tester (`Interested`, `Wants more information`, `Requests WhatsApp details`, `Requests a callback`, `Not interested`, `Out of office`, `No response`).
6. **Verification Centre (`06`):** Prioritizes Low-confidence, unverified-contact, and privacy-flagged records. Supports Confirm Business, Reject Business, Confirm Contact, and inline edits with a permanent `LeadAuditLog` preserving the original AI snapshot.
7. **Analytics (`07`):** Real-time 15-metric Agent Performance grid and 9-stage funnel (`DISCOVERED → QUALIFIED → VERIFIED → OUTREACH READY → CONTACTED → REPLIED → INTERESTED → MEETING → DEPLOYMENT OPPORTUNITY`) with multi-dimensional & date filters.
8. **Run History (`08`):** Saved runs with yield metrics, API usage/cost estimates, **Reopen Run**, and **Side-by-Side Run Comparison**.
9. **Settings (`09`):** Configurable defaults, 100-pt Fit scoring weights, confidence thresholds, economics modeling assumptions, cadence days, daily caps, Safe Demo Mode confirmation guard, and server-side API health indicators.

---

## Safe Demo Mode & Privacy Guardrails

- **`SAFE_DEMO_MODE=true` (Default):** All Resend emails route strictly to `DEMO_RECIPIENT_EMAIL` (default `divyatej_singh@pg27.mesaschool.co`) with `[DEMO — Intended for: {Name} <{Email}>]`, LinkedIn DMs target `DEMO_LINKEDIN_URL`, and WhatsApp launches target `DEMO_WHATSAPP_NUMBER`. Discovered businesses are never contacted during assessment.
- **Healthcare & Pharmacy Guardrails:** Flags back-office non-patient scoping (dental/optical/lab prep benches) and prohibits recording patient-identifiable data or clinical interactions.
- **Isolated Demo Sandbox:** Switch to **Demo Mode** in the top header to test both the **50-company Repair & Servicing (Delhi NCR & Hyderabad)** dataset and the **5-company Healthcare & Pharmacy (Delhi NCR)** secondary test batch completely offline.

---

## Verification & Testing

```bash
npm run typecheck   # TypeScript strict check
npm test            # 20-case automated verification suite
npm run build       # Production Next.js build + lint check
```

---

## GitHub & Vercel Deployment

1. **Push to GitHub:**
   ```bash
   git add -A
   git commit -m "Build Human Archive Autonomous BD Operations Platform"
   git push origin main
   ```
2. **Deploy on Vercel:**
   - Import the GitHub repository in Vercel (Framework: **Next.js**).
   - Provision a pooled PostgreSQL database (Neon or Supabase) and set `DATABASE_URL` (`scripts/prisma-provider.js` automatically switches Prisma from `sqlite` to `postgresql` during `npm run build`).
   - Set environment variables in Vercel Project Settings: `DATABASE_URL`, `SERPER_API_KEY`, `GEMINI_API_KEY`, `ZEROBOUNCE_API_KEY`, `RESEND_API_KEY`, `RESEND_FROM`, `SAFE_DEMO_MODE=true`, `DEMO_RECIPIENT_EMAIL`, `DEMO_LINKEDIN_URL`, `DEMO_WHATSAPP_NUMBER`, and optional `AUTH_ALLOWED_EMAILS` / `AUTH_PASSWORD` / `AUTH_SECRET`.
   - Vercel Cron (`vercel.json`) triggers `/api/outreach/followups` daily at 09:00 UTC.
