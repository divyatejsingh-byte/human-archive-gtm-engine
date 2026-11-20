import { db } from "./db";
import { countOpenRoles, detectTools, estimateLocations } from "./signals";

// Fictional but realistic US companies matching the current ICP (tax / compliance / legal / accounting, >$20M, US, 50+ employees,
// data warehouse highlighted but never required). Domains are illustrative; page text is hand-written sample data.
interface Seed {
  name: string;
  domain: string;
  pages: { kind: string; path: string; text: string }[];
}

export const SEEDS: Seed[] = [
  {
    // Clean qualifier: stated revenue, 300+ employees, US, HAS a data warehouse (Snowflake + dbt on the careers page).
    name: "Harbor & Pine CPAs",
    domain: "harborpinecpa.com",
    pages: [
      { kind: "home", path: "/", text: "Harbor & Pine CPAs\nTax preparation, tax advisory, accounting and bookkeeping for families and growing businesses across the Southeast.\nWith 23 offices across North Carolina, South Carolina, Georgia and Tennessee, we are a neighbor wherever you do business." },
      { kind: "about", path: "/about", text: "Harbor & Pine Group is a regional CPA and advisory firm headquartered in Charlotte, North Carolina, with more than 310 employees and about $85 million in annual revenue. Since 2023 we have been backed by a private equity partner and have completed the acquisition of four local firms.\nOur teams use TaxDome for client portals, Karbon for workflow, CCH for tax prep, and each office still keeps its own client list in Excel spreadsheets.\nOur two-person marketing team supports all offices.\nMarcus Lee, Managing Partner\nDana Whitfield, Chief Operating Officer" },
      { kind: "careers", path: "/careers", text: "Careers\nTax Preparer - Charlotte\nSenior Accountant - Raleigh\nAdvisory Manager - Atlanta\nData Analyst, Client Insights - Charlotte: build dashboards on our Snowflake warehouse using dbt and SQL\nClient Coordinator - Nashville" },
      { kind: "news", path: "/news/delgado", text: "Mar 2026 - Harbor & Pine acquires Delgado Tax & Advisory, adding 3 offices in Tennessee." },
    ],
  },
  {
    // Qualifier with ESTIMATED revenue: revenue not stated, 180 team members, US, no warehouse signal.
    name: "FileFast LLC Services",
    domain: "filefastllc.com",
    pages: [
      { kind: "home", path: "/", text: "FileFast\nForm your LLC online in minutes. Registered agent service, EIN, operating agreements and annual report compliance filings for every state.\nTrusted by 400,000 small businesses." },
      { kind: "about", path: "/about", text: "FileFast is an online business formation and compliance company headquartered in Austin, Texas, with about 180 team members.\nOur Compliance Plan launched this year to handle annual report reminders and registered agent renewals.\nOur five marketing professionals run lifecycle campaigns out of HubSpot and Mailchimp, while filing status lives in our order system and spreadsheets.\nPriya Raman, VP Marketing\nTom Eckhart, Chief Operating Officer" },
      { kind: "careers", path: "/careers", text: "Careers\nCustomer Success Specialist\nFiling Operations Manager\nGrowth Marketing Manager" },
    ],
  },
  {
    // Borderline qualifier: law firm, 95 team members, revenue unknown (estimate under $20M), US, Clio + Power BI but no warehouse.
    name: "Larkspur Legal Partners",
    domain: "larkspurlegal.com",
    pages: [
      { kind: "home", path: "/", text: "Larkspur Legal Partners\nA full-service law firm for growing companies: corporate, employment, litigation and regulatory counsel.\nSix offices across Illinois, Wisconsin and Indiana." },
      { kind: "about", path: "/about", text: "Larkspur Legal Partners is a law firm headquartered in Chicago, Illinois, with 95 team members including attorneys and paralegals.\nMatters are managed in Clio, billing reports are built in Power BI, and the business development team keeps referral lists in Excel spreadsheets.\nOne marketing coordinator supports the whole firm.\nElena Brandt, Managing Partner\nJonah Reyes, Director of Marketing" },
      { kind: "careers", path: "/careers", text: "Careers\nAssociate Attorney - Chicago\nParalegal - Madison\nLegal Operations Manager - Chicago" },
    ],
  },
  {
    // Reject: too small (22 employees, ~$3M) even though it is an accounting business.
    name: "Brightline Bookkeeping Co",
    domain: "brightlinebooks.com",
    pages: [
      { kind: "home", path: "/", text: "Brightline Bookkeeping\nMonthly bookkeeping, payroll and accounting for local small businesses." },
      { kind: "about", path: "/about", text: "Brightline Bookkeeping is a small accounting firm headquartered in Boise, Idaho, with 22 employees and about $3 million in annual revenue.\nWe use QuickBooks and keep client contacts in a shared spreadsheet.\nJulie Marsh, Managing Partner" },
    ],
  },
  {
    // Reject: compliance business, large and HAS a warehouse (BigQuery), but headquartered in the UK. Shows the warehouse highlight on a rejected lead.
    name: "Thames & Co Compliance",
    domain: "thamescompliance.com",
    pages: [
      { kind: "home", path: "/", text: "Thames & Co Compliance\nRegulatory compliance, entity formation and annual filings for international companies." },
      { kind: "about", path: "/about", text: "Thames & Co Compliance is headquartered in London, United Kingdom, with more than 400 employees and about $60 million in annual revenue.\nOur analytics team runs reporting on BigQuery and dbt.\nRichard Hale, Managing Partner" },
      { kind: "careers", path: "/careers", text: "Careers\nAnalytics Engineer - London: BigQuery, dbt, Looker\nCompliance Analyst - Manchester" },
    ],
  },
];

export async function seedSamples() {
  for (const s of SEEDS) {
    await db.company.deleteMany({ where: { domain: s.domain } });
    const c = await db.company.create({ data: { name: s.name, domain: s.domain } });
    for (const p of s.pages) {
      await db.snapshot.create({
        data: {
          companyId: c.id,
          url: `https://${s.domain}${p.path}`,
          kind: p.kind,
          text: p.text,
          locationCount: estimateLocations(p.text),
          openRoles: p.kind === "careers" ? countOpenRoles(p.text) : null,
          tools: JSON.stringify(detectTools(p.text)),
        },
      });
    }
  }
  return SEEDS.length;
}
