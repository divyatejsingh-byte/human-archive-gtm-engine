# 2-Minute Demo Video Script (Loom) — Human Archive GTM Engine

**Target Length:** `1:45 – 1:55` (strictly under 2:00)  
**Pre-flight Before Hitting Record:**
1. Open `http://localhost:3000/` in your browser (`next start` is already running).
2. *(Optional for live Chromium LinkedIn send on camera):* Open your VS Code/PowerShell terminal once before recording, run `npm run linkedin:login`, sign into LinkedIn so `.linkedin-auth.json` saves, then set `LINKEDIN_PLAYWRIGHT_EXEC=true` in `.env` and restart `npm run start`. *(Note: LinkedIn profile `https://www.linkedin.com/in/roshan-s-337760211` is already set in `DEMO_LINKEDIN_URL`, and Resend is already live and routed safely to `divyatej_singh@pg27.mesaschool.co`.)*
3. Have your Gmail (`divyatej_singh@pg27.mesaschool.co`) and `https://www.linkedin.com/in/roshan-s-337760211` open in background tabs so you can show the Safe-Mode messages immediately after sending!

---

## Shot-by-Shot Recording Plan

### `0:00 – 0:20` | Landing Page & 5-Step Process Overview
- **Screen:** `http://localhost:3000/` (Landing Page `#process` section visible).
- **Say:** *"Hi team — this is Human Archive GTM Engine, an autonomous BD agent built so anyone on the Partnerships team can run the Monday Morning Test without asking a question. You give it an industry and cities, and it runs discovery, dual scoring, zero-credit decision-maker enrichment, safe outreach, and 15-column export."*
- **Click:** **Start a Live Search →** (opens `#runner`).

### `0:20 – 0:45` | Guided Search & Live 50-Business Pipeline Results
- **Screen:** Briefly show `#runner` inputs (`Repair and Servicing`, `Delhi NCR, Hyderabad`, `Target: 50`), then click **View Pipeline (`#leads`)** or **Previous Searches (`#history`)** → reopen your completed `Repair and Servicing` run (`48` verified workshops after audit).
- **Say:** *"Here is a completed live run for Repair and Servicing in Delhi NCR and Hyderabad. Serper found 50 unique workshops after removing 27 duplicates. Gemini scores both Business Fit and Evidence Confidence separately, and our Verification Centre caught and removed 2 training institutes plus fixed 6 noisy contacts."*
- **Click:** Open **Vedh Electronics (Rank #1)** side drawer → briefly click **Source & Proof** tab to show the real Google Maps URL, LinkedIn link, and zero-credit DNS MX pattern (`chetanya@vedhelectronics.com`) labeled honestly as *Partially verified*.

### `0:45 – 1:25` | Safe-Mode Email Send + LinkedIn DM + Auto-Stop
- **Screen:** Click **Draft Email Message** → opens `#outreach` on Rank #1 (*Vedh Electronics*). Point to the **Safe Test Mode** banner (`divyatej_singh@pg27.mesaschool.co` & `roshan-s-337760211`).
- **Say:** *"Every draft is ~5 plain-language lines signed off as Human Archive Partnerships. Notice Safe Test Mode is on so no real business gets messaged."*
- **Click:**
  1. Click **Send Email (Safe Mode)** → show confirmation toast + switch to Gmail tab briefly to show `[DEMO — Intended for: Chetanya Ved <chetanya@vedhelectronics.com>]` arrived from `onboarding@resend.dev`.
  2. Click **Send LinkedIn DM (Safe Mode)** → show it targeting `roshan-s-337760211` (and show message if Playwright executed, or Safe Audit Log).
  3. Open **Simulate Reply & Auto-Stop** → pick **"Interested"** → show follow-ups instantly flipping to `STOPPED (Reply Received)` so Day 3/6 follow-ups never spam a prospect who replied.

### `1:25 – 1:50` | Progress Metrics & Exact 15-Column CSV Export
- **Screen:** Click **Export CSV** in `#leads` (or show the imported Google Sheet tab with all 15 exact columns + `Checked by you` / `Edited by hand` populated). Glance at **Progress (`#analytics`)** showing `~$0.24` total API spend (~₹20) with **$0 Hunter credits** and **Closed-Loop Learned Rules**.
- **Say:** *"Finally, one click exports the exact 15-column Google Sheet with human audit trails intact, at roughly 24 cents for a 50-lead run. Thanks!"*

---

## Final 4-Step Submission Checklist (`shivangi@humanarchive.ai`)

1. **Google Sheet (48 Audited Live Businesses):**
   - Open Google Sheets → `File → Import → Upload` → choose `exports/human-archive-repair-50-live.csv`.
   - Set **Share → Anyone with the link (Viewer)**.
2. **GitHub Repo (Zero Keys Exposed):**
   - Confirm `.env`, `.linkedin-auth.json`, and `prisma/dev.db*` are untracked (`git status` verified clean), then push to GitHub (public or link-shared).
3. **2-Page Write-Up:**
   - Paste `SUBMISSION_WRITEUP.md` into a Google Doc (verify it fits cleanly within 2 pages; fill in your GitHub, Loom, and Sheet links at the top) → **Share → Anyone with the link (Viewer)**.
4. **Email to Shivangi:**
   - **To:** `shivangi@humanarchive.ai`
   - **Subject:** `BD Intern Assessment – [Your Name] – Repair and Servicing`
   - **Body:** Attach all 4 links (*GitHub repo/live link*, *2-min Loom video*, *Google Sheet*, *2-page write-up*) before **11:59 PM**.
