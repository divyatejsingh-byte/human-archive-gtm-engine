// Picks the Prisma datasource provider from DATABASE_URL so one schema serves both setups:
//   file:...        -> sqlite   (local dev)
//   postgres(ql)://  -> postgresql (Vercel / production)
// Runs before `prisma generate` in the build. Safe to run repeatedly.
const fs = require("fs");
const path = require("path");
const file = path.join(__dirname, "..", "prisma", "schema.prisma");
let url = process.env.DATABASE_URL || "";
if (!url) {
  try { url = (fs.readFileSync(path.join(__dirname, "..", ".env"), "utf8").match(/^DATABASE_URL=["']?([^"'\r\n]+)/m) || [])[1] || ""; } catch {}
}
const provider = /^postgres(ql)?:\/\//i.test(url) ? "postgresql" : url.startsWith("file:") ? "sqlite" : null;
const soft = process.argv.includes("--soft"); // install step: warn only; the build step enforces
if (!provider) {
  if (process.env.VERCEL && !soft) { console.error("DATABASE_URL is missing or not a postgres:// URL. Set it in the Vercel project's environment variables."); process.exit(1); }
  console.log("[prisma-provider] DATABASE_URL not set; leaving schema as is."); process.exit(0);
}
if (process.env.VERCEL && provider !== "postgresql" && !soft) { console.error("On Vercel DATABASE_URL must be a postgres:// URL (SQLite files do not persist on serverless)."); process.exit(1); }
const s = fs.readFileSync(file, "utf8");
const next = s.replace(/(datasource db \{\s*provider\s*=\s*")[a-z]+(")/, `$1${provider}$2`);
if (next !== s) { fs.writeFileSync(file, next); }
console.log(`[prisma-provider] datasource provider = ${provider}`);
