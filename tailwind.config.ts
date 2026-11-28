import type { Config } from "tailwindcss";

/**
 * Design tokens. Colours are CSS variables (app/globals.css) so every step of the workflow can carry its own accent colour:
 *   accent / accent-text / tint  = the colour of the CURRENT step (set by data-step on a wrapper)
 * The default Tailwind `slate` and `indigo` scales are remapped, so existing classes pick up the warm palette:
 *   slate = warm stone neutrals (50 porcelain ... 900 ink),  indigo = a true indigo.
 */
const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;
const scale = (prefix: string, steps: number[]) => Object.fromEntries(steps.map((s) => [s, v(`${prefix}-${s}`)]));

export default {
  content: ["./app/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      colors: {
        ink: v("ink"),
        body: v("body"),
        meta: v("meta"),
        canvas: v("canvas"),
        surface: v("surface"),
        sidebar: v("sidebar"),
        sand: v("sidebar"),
        accent: { DEFAULT: v("accent"), text: v("accent-text") },
        tint: v("tint"),
        cobalt: { DEFAULT: v("cobalt"), dark: v("cobalt-dark") },
        lavender: v("tint"),
        slate: scale("slate", [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]),
        indigo: scale("indigo", [50, 100, 200, 300, 400, 500, 600, 700, 800, 900]),
        emerald: scale("emerald", [50, 100, 200, 500, 600, 700]),
        amber: scale("amber", [50, 100, 200, 500, 600, 700]),
        rose: scale("rose", [50, 100, 200, 500, 600, 700]),
      },
      borderColor: { DEFAULT: v("hairline") },
      boxShadow: { xs: "0 1px 3px rgba(15, 23, 42, 0.06)", card: "0 1px 3px rgba(15, 23, 42, 0.06)", lift: "0 6px 18px rgba(15, 23, 42, 0.08)" },
    },
  },
  plugins: [],
} satisfies Config;
