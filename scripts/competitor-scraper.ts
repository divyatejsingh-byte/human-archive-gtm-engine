// CLI for competitor intelligence (works anywhere Node runs, no server needed):
//   npx tsx scripts/competitor-scraper.ts --all                 # Top 10 + whitespace synthesis
//   npx tsx scripts/competitor-scraper.ts braze.com hubspot.com # specific tracked domains
//   npx tsx scripts/competitor-scraper.ts --add "Acme" acme.com smb_email_crm
//   npx tsx scripts/competitor-scraper.ts --due                 # 5-day sync: only competitors past their window
import { db } from "../lib/db";
import { addCompetitor, analyzeCompetitor, autoSyncIfDue, ensureCompetitorSeed, synthesizeWhitespace } from "../lib/competitors";
import { rootDomain } from "../lib/scraper";

async function main() {
  const args = process.argv.slice(2);
  await ensureCompetitorSeed();
  if (args[0] === "--add") {
    const [, name, domain, category] = args;
    const c = await addCompetitor({ name, domain, category });
    console.log("added", c.domain);
    args.splice(0, args.length, c.domain);
  }
  if (args.includes("--due")) {
    // The 5-day rule: refresh every competitor never analyzed or last analyzed >= 5 days ago, then re-synthesize whitespace.
    const r = await autoSyncIfDue({ force: true, inline: true, budgetMs: 60 * 60_000 });
    return console.log("sync:", r);
  }
  const all = args.includes("--all");
  const targets = all
    ? await db.competitor.findMany({ orderBy: { createdAt: "asc" } })
    : await db.competitor.findMany({ where: { domain: { in: args.map(rootDomain) } } });
  if (!targets.length) return console.log('Usage: tsx scripts/competitor-scraper.ts --all | <domain...> | --add "Name" domain category');
  for (const [i, c] of targets.entries()) {
    process.stdout.write(`[${i + 1}/${targets.length}] ${c.name} ... `);
    try {
      const r = await analyzeCompetitor(c.id);
      console.log(`${r.pages} pages, ${r.reviews} review snippets (${r.mode})`);
    } catch (e) {
      console.log(`FAILED: ${(e as Error).message}`);
    }
  }
  if (all) console.log("whitespace:", await synthesizeWhitespace());
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
