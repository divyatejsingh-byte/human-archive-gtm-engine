/**
 * Real-data-only mode. When ON, every code path that could produce made-up output is refused instead of faking it:
 *   - contact lookup without a live Hunter key (would invent first.last@domain addresses)
 *   - email drafting without Gemini (templates make generic claims that are not about the company)
 *   - "Approve & send" without a Resend key (would record a send that never happened)
 *   - sample companies, starter competitor profiles and the starter market synthesis
 * Defaults to ON when running on Vercel; set REAL_DATA_ONLY=true/false to override anywhere.
 */
export const strictMode = () => {
  const v = process.env.REAL_DATA_ONLY;
  if (v === "true") return true;
  if (v === "false") return false;
  return !!process.env.VERCEL;
};
