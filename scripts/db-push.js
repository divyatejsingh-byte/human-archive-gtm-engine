// On a Vercel PRODUCTION build, create/update the Postgres tables from prisma/schema.prisma. Locally this does nothing (use `npm run setup`).
// Preview builds (any non-main branch or pull request) skip it: a preview must never alter the production database.
// A failure here fails the deploy on purpose, so you never go live against a database with missing tables.
if (!process.env.VERCEL) { console.log("[db-push] not on Vercel; skipping."); process.exit(0); }
if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") { console.log(`[db-push] ${process.env.VERCEL_ENV} build; the database is only changed by production builds. Skipping.`); process.exit(0); }
const { execSync } = require("child_process");
execSync("npx prisma db push --skip-generate", { stdio: "inherit" });
