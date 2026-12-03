# Human Archive — BD Intern Assessment Write-Up

**Industry Chosen:** Repair and Servicing (Delhi NCR & Hyderabad)  
**Agent / Code:** *Human Archive GTM Engine* (`human-archive-bd-agent`, Next.js 15 + TypeScript + Prisma)  
**Deliverables Attached:** Live App / GitHub Repo · 2-Min Demo Video · 48-Row Google Sheet (`exports/human-archive-repair-50-live.csv`)

---

## 1. How It Works

The agent takes an **Industry** and **Cities** (plus minimum worker threshold) and runs a 5-stage pipeline (`discover → score → enrich → draft → queue`) designed for the Monday Morning Test:

1. **Multi-Source Discovery & Deduplication (`lib/ha-discover.ts`):** Uses **Serper.dev** (Google Maps Places + Organic Search) across 10+ industry-tailored queries in Delhi NCR and Hyderabad. Collapses duplicates using 5 signals (normalized domain, fuzzy company slug, phone digits, Google Maps CID, and site overlap) and filters out pure retail kiosks, spare-parts counters, and aggregator directories (`Justdial`, `IndiaMART`, `Urban Company`).
2. **Dual Scoring & Ranking (`lib/ha-score.ts`, `lib/ha-intelligence.ts`):** Uses **Google Gemini (`gemini-flash-latest`) Structured Outputs** with a deterministic heuristic fallback. Every site receives two separate scores:
   - **Business Fit Score (0–100):** Hands-On Task Richness (35), Site Scale & Worker Density (30), Decision Speed (20), Contact Verifiability (15) — favoring multi-bench workshops and regional chains where one owner/head can approve quickly.
   - **Evidence Confidence Score (0–100):** Tracks whether company existence, website, branches, worker count, and decision-maker are directly verified vs. AI-estimated, ensuring estimates never masquerade as facts.
3. **Zero-Credit Decision-Maker & Email Enrichment (`lib/ha-contacts.ts`, `lib/hunter.ts`):** Runs a targeted LinkedIn people search (`site:linkedin.com/in/`) via Serper, then scrapes the company’s homepage, `/contact`, and `/about` pages plus Serper organic results for public emails (filtering `noreply@`, placeholders, and asset filenames). When no public email is posted and the company uses a custom domain, Node’s built-in `dns/promises` (`resolveMx`) verifies live mail servers and generates a `first@domain` candidate labeled strictly as **`Partially verified`** (`Pattern-matched — MX verified via DNS`).
4. **Outreach Drafting & Queueing (`lib/ha-outreach.ts`, `lib/ha-scripts.ts`):** Generates a personalised ~5-line opening email, Day 3 and Day 6 follow-ups, LinkedIn connect note + DM, 3-line WhatsApp message, and 30-second phone script signed **`— Human Archive Partnerships`**.

---

## 2. How I Checked It

From our live **Repair and Servicing** run (`runId: cmx7fati40000ocug587dz6y3`, Delhi NCR + Hyderabad):

- **Raw → Deduplicated → Audited Funnel:** Discovery collapsed **27** duplicates into **50** real workshops (**26** Delhi NCR, **24** Hyderabad).
- **Right First Time (42 / 50):** **42** businesses were genuine hands-on repair workshops (multi-brand TV, laptop/PCB micro-soldering, EV two-wheeler, medical equipment, and appliance centres). I spot-checked websites, Google Maps CIDs, and LinkedIn links directly in the Verification Centre.
- **Fixed by Hand (6 / 50):** Spot-checking LinkedIn/email matches caught **6** noisy contacts caused by generic workshop names:
  1. *LAPTOP SERVICE WORLD* — cleared brand-parsed name (`Laptopserviceworld In`), kept verified Gmail + phone.
  2. *All In One Repair Shop* — removed false overseas LinkedIn match (`Roberto G.`), kept verified Hyderabad phone.
  3. *Appliance cares* — removed US news-anchor LinkedIn match (`Brandon Adams`), kept verified Delhi phone.
  4. *ev.care* — removed unrelated global LinkedIn profile (`Oleksandr Chumachenko`), reset to workshop manager.
  5. *Full repairing service* — removed generic `info@gmail.com` match, kept verified phone and website.
  6. *Electronics Care* — normalized owner name (`Rupesh`) from verified public Gmail `rupesh.panasonic@gmail.com`.
- **Removed (2 / 50):** Disqualified **Multitech Institute** and **ECS Technologies** because both operate as repair *training institutes* (violating the rule: *"not trainees acting it out"*). The exported Google Sheet transparently contains the **48** remaining qualified workshops (**25** Delhi NCR, **23** Hyderabad) and triggers the Closed-Loop Learning engine to auto-exclude training institutes on future runs.

---

## 3. Outreach & Deliverability / Anti-Ban Guardrails

- **Sending Stack:** Emails dispatch via **Resend API**; LinkedIn DMs automate via local **Playwright Chromium** (`scripts/send-linkedin-dm.ts`) using saved session cookies (`.linkedin-auth.json`, gitignored). During testing and the demo video, **`SAFE_DEMO_MODE=true`** forces every email to `divyatej_singh@pg27.mesaschool.co` (with `[DEMO — Intended for: Name <Email>]`) and every LinkedIn DM to `DEMO_LINKEDIN_URL` (`linkedin.com/in/roshan-s-337760211`).
- **Real Sample Opening Email (Rank #1 — *Vedh Electronics*, Hyderabad):**
  > Hi Chetanya, I came across Vedh Electronics and your TV repair work in Hyderabad.  
  > Your team's hands-on work with display bonding and board-level micro-soldering caught our attention.  
  > Human Archive compensates businesses for eligible recording hours while technicians do their normal job.  
  > Workers simply wear a small cap camera with minimal to zero disruption to their daily workflow.  
  > Are you open to a quick 5-minute call this week to see if this is a fit?  
  > — Human Archive Partnerships
- **Real Sample LinkedIn DM (~4 lines, plain language):**
  > Hi Chetanya, thanks for connecting — I reached out because Vedh Electronics's TV & PCB repair work in Hyderabad is a strong match for Human Archive (YC W26).  
  > We deploy on-site for 1–2 days with small cap cameras so technicians keep working normally, and compensate the business for eligible recording hours.  
  > Happy to send a 1-page overview or jump on a 5-minute call if you're open to exploring a pilot.
- **Follow-Up Cadence & Auto-Stop:** Sends **Day 0** initial outreach, **Day 3** short follow-up, and **Day 6** polite breakup check-in (2 follow-ups max). A 7-outcome **Reply Classifier & Auto-Stop** immediately halts all scheduled follow-ups and blocks duplicate sends whenever a prospect replies (*Interested*, *More Info*, *Not Interested*, etc.) or is disqualified.
- **Spam & Ban Prevention:** Enforces daily server caps (**25 emails/day**, **15 LinkedIn DMs/day**), duplicate-send database locks, DNS MX pre-verification before generating domain patterns, plain-text ~5-line emails with zero tracking pixels or spammy links, and Playwright human-like delays (`slowMo: 120ms`, wait pauses).

---

## 4. Numbers (Observed Live Run + Scale Math)

- **Observed 50-Lead Run Performance (`cmx7fati40000ocug587dz6y3`):**
  - **Runtime:** ~**10.8 minutes** total active execution (`29s` discover, `~240s` Gemini score, `69s` contact & MX enrich, `307s` Gemini drafting, `<1s` queue).
  - **API Calls & Cost:** **187** successful Serper requests (`$0.187`), **100** Gemini calls (`$0.050`), **$0.00** Hunter credits (100% replaced by zero-credit website scraping + Node DNS MX). **Total estimated cost: ~$0.24 (~₹20) per 50-business run** (excluding actual invoice variations).
  - **Channel Breakdown (48 active leads):** Email (`12`), LinkedIn (`9`), WhatsApp (`24`), Walk-in (`3`).
- **Expected 50-Lead Funnel *(BD planning estimates, not guarantees)*:** Across ~45–48 contacted repair shops using multi-channel follow-ups (Email/LinkedIn + WhatsApp/phone for shop-floor owners), a realistic cold B2B Indian SMB expectation is **15–22% reply rate (7–10 replies)** → **4–6 short scoping calls** → **2–3 confirmed 1–2 day deployments** within 5 working days.
- **Scaling to 500 Businesses:** Cost scales linearly to **~$2.40 (~₹200)** for Serper + Gemini and ~1.5–2 hours of batched API execution. However, outreach throttling becomes the bottleneck: at safe caps (**25 emails/day** and **15 LinkedIn DMs/day** per sender), 500 businesses require **~2–3 sending mailboxes** across ~1–2 weeks (plus a dedicated telecaller/WhatsApp coordinator for workshops with phone-only listings).

---

## 5. What Still Needs a Human & One-Week Roadmap

- **Human Checkpoints Required Today:** (1) Spot-checking Google Maps names vs. LinkedIn hits on identically named small shops (*caught 6 mismatches above*); (2) phone/WhatsApp rapport with single-site workshop owners (`24/48` leads are best reached on WhatsApp/phone rather than cold email); (3) confirming true on-floor technician count before dispatching cap cameras.
- **With One More Week, I Would Fix First:**
  1. Add **city/India geo-filtering** on Serper LinkedIn queries so global profiles (`Roberto G.`, `Brandon Adams`) never attach to generic Indian shop names.
  2. Skip aggregator/Google share links (`g.page`, `google.com/goto`) during website extraction so only true business domains enter `Company name + website`.
  3. Add **WhatsApp Business Cloud API** webhook replies alongside Resend so WhatsApp check-ins auto-log replies and stop email follow-ups seamlessly.
