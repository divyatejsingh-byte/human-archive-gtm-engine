// CLI: npx tsx scripts/scraper.ts example.com other.com
//      npx tsx scripts/scraper.ts --query "multi-location HVAC companies"
import { discoverDomains, scrapeDomain } from "../lib/scraper";

async function main() {
  const args = process.argv.slice(2);
  let domains: string[] = [];
  const qi = args.indexOf("--query");
  if (qi >= 0) domains = await discoverDomains(args[qi + 1] ?? "", 5);
  else domains = args;
  if (!domains.length) {
    console.log('Usage: tsx scripts/scraper.ts <domain...> | --query "<vertical query>"');
    return;
  }
  for (const d of domains) console.log(await scrapeDomain(d));
}
main().then(() => process.exit(0));
