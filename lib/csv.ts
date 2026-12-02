/**
 * One CSV cell. Text that starts with = + - @ (or a tab / carriage return) would be run as a formula by Excel and Sheets, and company names, contact
 * names and subjects come from scraped pages and the web, so those get a leading apostrophe. Quotes are doubled as usual.
 */
export const csvCell = (s: string | null | undefined) => {
  const t = s ?? "";
  const safe = /^[=+\-@\t\r]/.test(t) ? `'${t}` : t;
  return `"${safe.replace(/"/g, '""')}"`;
};
