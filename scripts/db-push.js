// On Vercel, create/update the Postgres tables from prisma/schema.prisma. Locally this does nothing (use `npm run setup`).
// A failure here fails the deploy on purpose, so you never go live against a database with missing tables.
if (!process.env.VERCEL) { console.log("[db-push] not on Vercel; skipping."); process.exit(0); }
const { execSync } = require("child_process");
execSync("npx prisma db push --skip-generate", { stdio: "inherit" });
