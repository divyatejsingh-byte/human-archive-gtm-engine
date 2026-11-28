/** One-off: checks the three third-party headquarters quotes found by the researchers against their pages. */
import * as cheerio from "cheerio";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const norm = (s: string) => s.toLowerCase().replace(/[‘’]/g, "'").replace(/[^a-z0-9 ,'-]+/g, " ").replace(/\s+/g, " ").trim();
const items = [
  { firm: "Bass, Berry & Sims", quote: "the Nashville-headquartered firm announced Friday", url: "https://www.mlex.com/pulse/mid-law/articles/2530199/bass-berry-hires-society-54-co-founder-to-lead-growth" },
  { firm: "Adams and Reese", quote: "New Orleans, LA (HQ)", url: "https://legacy.vault.com/company-profiles/law/adams-and-reese-llp" },
  { firm: "Whiteford", quote: "USA - Head office Maryland 7 Saint Paul Street, Baltimore, Maryland, USA, MD 21202-1636", url: "https://chambers.com/law-firm/whiteford-taylor-preston-llp-usa-5:65520" },
];
(async () => {
  for (const i of items) {
    try {
      const r = await fetch(i.url, { headers: { "user-agent": UA }, redirect: "follow", signal: AbortSignal.timeout(20000) });
      if (!r.ok) { console.log(i.firm, "HTTP", r.status); continue; }
      const $ = cheerio.load(await r.text()); $("script,style,noscript").remove();
      console.log(i.firm, norm($("body").text()).includes(norm(i.quote)) ? "FOUND" : "quote not on page");
    } catch (e) { console.log(i.firm, "error", (e as Error).message); }
  }
})();
