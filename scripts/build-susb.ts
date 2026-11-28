/**
 * Builds lib/data/susb-2021.json from the public US Census Bureau "Statistics of U.S. Businesses" 2021 file:
 *   https://www2.census.gov/programs-surveys/susb/datasets/2021/us_state_naics_detailedsizes_2021.txt
 *   npx tsx scripts/build-susb.ts <path-to-us_state_naics_detailedsizes_2021.txt>
 * Keeps ONLY what the market-sizing card needs: employer firms and establishments for four NAICS sectors for the US, plus NAICS 54 and 52 for each state (the file has no 4-digit state rows),
 * by enterprise employment size bracket from 20 employees up (plus the all-sizes total). Nothing is estimated here.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const SECTORS: Record<string, string> = { "5411": "Legal Services", "5412": "Accounting, Tax Preparation, Bookkeeping & Payroll Services", "5416": "Management, Scientific & Technical Consulting Services", "523": "Securities, Commodity Contracts & Other Financial Investments", "54": "Professional, Scientific & Technical Services (all)", "52": "Finance & Insurance (all)" };
/** This file has state rows only for 2-digit sectors, so state weights come from NAICS 54 (for 5411, 5412, 5416) and NAICS 52 (for 523). */
/** Census "ENTRSIZEDSCR" number (the leading NN in "12: 50-74") to our bracket key. */
const BRACKETS: Record<string, string> = { "07": "20-24", "08": "25-29", "09": "30-34", "10": "35-39", "11": "40-49", "12": "50-74", "13": "75-99", "14": "100-149", "15": "150-199", "16": "200-299", "17": "300-399", "18": "400-499", "20": "500-749", "21": "750-999", "22": "1000-1499", "23": "1500-1999", "24": "2000-2499", "25": "2500-4999", "26": "5000+" };
const FIPS: Record<string, string> = { "00": "US", "01": "AL", "02": "AK", "04": "AZ", "05": "AR", "06": "CA", "08": "CO", "09": "CT", "10": "DE", "11": "DC", "12": "FL", "13": "GA", "15": "HI", "16": "ID", "17": "IL", "18": "IN", "19": "IA", "20": "KS", "21": "KY", "22": "LA", "23": "ME", "24": "MD", "25": "MA", "26": "MI", "27": "MN", "28": "MS", "29": "MO", "30": "MT", "31": "NE", "32": "NV", "33": "NH", "34": "NJ", "35": "NM", "36": "NY", "37": "NC", "38": "ND", "39": "OH", "40": "OK", "41": "OR", "42": "PA", "44": "RI", "45": "SC", "46": "SD", "47": "TN", "48": "TX", "49": "UT", "50": "VT", "51": "VA", "53": "WA", "54": "WV", "55": "WI", "56": "WY" };

type Cell = [firms: number, estb: number];
const out: Record<string, Record<string, { total: Cell; b: Record<string, Cell> }>> = {};
const file = process.argv[2];
if (!file) throw new Error("pass the path to us_state_naics_detailedsizes_2021.txt");
const lines = readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean);
let kept = 0;
for (const line of lines.slice(1)) {
  const f = line.split(",");
  const state = FIPS[f[0]], naics = f[1];
  if (!state || !SECTORS[naics]) continue;
  const code = f[2];
  const dscr = line.match(/(\d\d):\s*[^,]*(?:,[^,]*)*$/)?.[1]; // the "NN: label" at the end of the row (labels with thousands contain commas)
  const firms = Number(f[3]), estb = Number(f[4]);
  if (!Number.isFinite(firms) || !Number.isFinite(estb)) continue;
  const sec = ((out[naics] ??= {})[state] ??= { total: [0, 0], b: {} });
  if (code === "01") { sec.total = [firms, estb]; kept++; continue; }
  // the size description tells which bracket this row is (its code column is not in size order)
  const key = dscr && BRACKETS[dscr];
  if (key) { sec.b[key] = [firms, estb]; kept++; }
}
const dest = path.resolve(__dirname, "../lib/data/susb-2021.json");
writeFileSync(dest, JSON.stringify({
  source: "US Census Bureau, Statistics of U.S. Businesses (SUSB), 2021",
  url: "https://www2.census.gov/programs-surveys/susb/datasets/2021/us_state_naics_detailedsizes_2021.txt",
  note: "Employer firms and establishments by enterprise employment size, for four NAICS sectors, US and states. Counts are Census figures, not estimates.",
  sectors: SECTORS, data: out,
}));
const us = out["5411"]["US"];
const sum = (keys: string[]) => keys.reduce((a, k) => a + (us.b[k]?.[0] ?? 0), 0);
console.log(`kept ${kept} cells. Legal Services US: total firms ${us.total[0]}, 50+ ${sum(["50-74", "75-99", "100-149", "150-199", "200-299", "300-399", "400-499", "500-749", "750-999", "1000-1499", "1500-1999", "2000-2499", "2500-4999", "5000+"])}`);
for (const n of Object.keys(SECTORS)) console.log(n, "states with data:", Object.keys(out[n] ?? {}).length);
