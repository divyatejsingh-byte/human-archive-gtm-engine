// One-command Vercel deploy:  node scripts/deploy-vercel.js        (or: npm run deploy:vercel)
//   --dry-run   validate vercel.env and the Vercel login/link, send nothing
//
// Why Node and not PowerShell: in Windows PowerShell, `$value | vercel env add ...` appends "\r\n" to the value, which corrupts URLs and API keys.
// Here each value goes to the Vercel CLI on stdin exactly as written, and every step's failure stops the run.
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const root = path.join(__dirname, "..");
// npm's global folder is often missing from PATH in PowerShell, which makes "vercel" look uninstalled.
if (process.env.APPDATA) process.env.PATH = `${process.env.PATH};${path.join(process.env.APPDATA, "npm")}`;
const dry = process.argv.includes("--dry-run");
const fail = (msg) => { console.error("\nSTOP: " + msg); process.exit(1); };
// Always go through npx: it works even when a global "vercel" is not on PATH, and it shares the login made with `npx vercel login`.
const vercel = (args, opts = {}) => spawnSync("npx", ["--yes", "vercel", ...args], { cwd: root, shell: process.platform === "win32", encoding: "utf8", ...opts });

// 1. Read + validate vercel.env (values are never printed)
const file = path.join(root, "vercel.env");
if (!fs.existsSync(file)) fail("vercel.env not found in the project folder.");
const env = {};
for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z][A-Z0-9_]*)=(.*)$/);
  if (m && m[2].trim()) env[m[1]] = m[2].trim().replace(/^"(.*)"$/, "$1");
}
const required = ["DATABASE_URL", "AUTH_ALLOWED_EMAILS", "AUTH_PASSWORD", "AUTH_SECRET", "CRON_SECRET", "GEMINI_API_KEY", "ZEROBOUNCE_API_KEY", "SERPER_API_KEY"];
const missing = required.filter((k) => !env[k]);
if (missing.length) fail("vercel.env is missing or has empty values for: " + missing.join(", "));
if (!/^postgres(ql)?:\/\//i.test(env.DATABASE_URL)) fail("DATABASE_URL must start with postgresql:// (a Neon/Supabase connection string).");
if (env.AUTH_SECRET.length < 32) fail("AUTH_SECRET must be at least 32 characters.");
console.log(`vercel.env OK: ${Object.keys(env).length} variables (${Object.keys(env).join(", ")})`);

// 2. Vercel login + link
const who = vercel(["whoami"]);
if (who.status !== 0) fail("Not logged in to Vercel. Run:  npx vercel login   (then run this again)");
if (!fs.existsSync(path.join(root, ".vercel", "project.json"))) fail("Project not linked. Run:  vercel link --yes --project sortment-pulse");
console.log(`Vercel: signed in as ${who.stdout.trim().split(/\r?\n/).pop()}, project linked`);
if (dry) { console.log("\nDry run finished: nothing was sent."); process.exit(0); }

// 3. Push every variable to Production (value on stdin, no trailing newline)
for (const [k, v] of Object.entries(env)) {
  const r = vercel(["env", "add", k, "production", "--force", "--yes"], { input: v });
  if (r.status !== 0) fail(`Could not set ${k}:\n${((r.stderr || "") + (r.stdout || "")).split(/\r?\n/).filter(Boolean).slice(-4).join("\n")}`);
  console.log(`  set ${k}`);
}

// 4. Deploy
console.log("\nDeploying to production...");
const d = vercel(["--prod", "--yes"], { stdio: "inherit" });
if (d.status !== 0) fail("The deploy failed. Read the error above, or run:  vercel inspect --logs   (then send it to Claude).");
console.log("\nDone. Your production URL is the 'Production:' / 'Aliased:' line above.");
