// Cheap deterministic signal extraction shared by the scraper, seed data and the mock analyzer.
export const TOOL_LIST = [
  "Clio", "TaxDome", "Karbon", "ServiceTitan", "HubSpot", "Mailchimp", "Salesforce",
  "CCH", "Canopy", "MyCase", "Housecall Pro", "Jobber", "QuickBooks", "Toast",
  "Mindbody", "Zenoti", "Constant Contact", "Excel", "spreadsheet",
];

/** Built-in tool list plus any extra tools to watch for (the ICP's "legacy tools watched", editable in the UI). */
export function detectTools(text: string, extra: string[] = []): string[] {
  const found = new Set<string>();
  for (const t of TOOL_LIST) {
    const re = new RegExp(`\\b${t}\\b`, t === "CCH" ? "" : "i");
    if (re.test(text)) found.add(t === "spreadsheet" || t === "Excel" ? "Spreadsheets" : t);
  }
  for (const t of extra) {
    const name = t.trim();
    if (!name || TOOL_LIST.some((x) => x.toLowerCase() === name.toLowerCase())) continue; // already covered above
    if (new RegExp(`(^|[^a-z0-9])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`, "i").test(text)) found.add(name);
  }
  return [...found];
}

export function estimateLocations(text: string): number | null {
  let max = 0;
  const re = /(\d{1,3})\+?\s+(?:[a-z]+\s)?(offices|locations|branches|clinics|studios|hotels|restaurants|service centers|markets|shops|stores)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) max = Math.max(max, parseInt(m[1], 10));
  return max || null;
}

export function countOpenRoles(text: string): number {
  const re = /\b(manager|coordinator|technician|associate|accountant|specialist|director|representative|preparer|paralegal|dispatcher|advisor|esthetician)\b/i;
  const lines = text.split(/\n/).filter((l) => re.test(l) && l.length < 140);
  return Math.min(lines.length, 60);
}

/* ---- Firmographic signals (shared by the mock extractor and the seed data) ---- */

const WAREHOUSE_TERMS: [string, RegExp][] = [
  ["Snowflake", /\bsnowflake\b/i],
  ["BigQuery", /\bbig ?query\b/i],
  ["Redshift", /\bredshift\b/i],
  ["Databricks", /\bdatabricks\b/i],
  ["Azure Synapse", /\bsynapse\b/i],
  ["Teradata", /\bteradata\b/i],
  ["dbt", /\bdbt\b/i],
  ["Fivetran", /\bfivetran\b/i],
  ["data warehouse", /\bdata[- ]?warehouse\b/i],
  ["data lake", /\bdata ?lake(house)?\b/i],
];

/** Data-warehouse technology mentions (careers pages, tech stacks, job posts). Evidence of a warehouse, never a requirement. */
export function detectWarehouse(text: string): string[] {
  return WAREHOUSE_TERMS.filter(([, re]) => re.test(text)).map(([name]) => name);
}

export function parseEmployees(text: string): number | null {
  let max = 0;
  const re = /(\d[\d,]*)\+?\s+(?:full[- ]time\s+)?(employees|team members|staff|professionals|colleagues|people)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) max = Math.max(max, parseInt(m[1].replace(/,/g, ""), 10));
  return max || null;
}

/** Annual revenue in USD millions when stated in the text (e.g. "$85 million in annual revenue", "revenue of $1.2 billion"). */
export function parseRevenueM(text: string): number | null {
  const unit = (u: string) => (/^(b|bn|billion)/i.test(u) ? 1000 : 1);
  const a = text.match(/\$\s?(\d+(?:\.\d+)?)\s?(billion|bn|b|million|mm|m)\b[^.\n]{0,50}\brevenue/i);
  if (a) return parseFloat(a[1]) * unit(a[2]);
  const b = text.match(/\brevenues?\b[^.\n$]{0,50}\$\s?(\d+(?:\.\d+)?)\s?(billion|bn|b|million|mm|m)\b/i);
  if (b) return parseFloat(b[1]) * unit(b[2]);
  return null;
}

const US_STATES = "Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming";
const FOREIGN = /(United Kingdom|\bUK\b|England|London|Manchester|Scotland|Canada|Toronto|Vancouver|Australia|Sydney|India|Mumbai|Bangalore|Singapore|Ireland|Dublin|Germany|Berlin|France|Paris|Netherlands|Amsterdam|UAE|Dubai)/;

const US_RE = new RegExp(String.raw`\b(${US_STATES})\b|United States|\bU\.?S\.?A?\b|,\s?[A-Z]{2}\b`);

/** HQ country from "headquartered/based in ..." sentences: "US", a foreign country marker, or null when unknown. */
export function detectHq(text: string): string | null {
  const sentences = text.split(/[\n.]/).filter((s) => /(headquartered|headquarters|based in|head office)/i.test(s));
  for (const s of sentences) {
    if (US_RE.test(s) && !FOREIGN.test(s)) return "US";
    const f = s.match(FOREIGN);
    if (f) return f[1] === "UK" || f[1] === "England" || f[1] === "London" || f[1] === "Manchester" || f[1] === "Scotland" ? "United Kingdom" : f[1];
  }
  return null;
}
