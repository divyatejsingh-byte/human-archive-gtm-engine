import type { Config } from "tailwindcss";

/**
 * Design tokens. Every colour is a CSS variable (see app/globals.css) so the whole app has a calm light theme and a dark theme
 * without touching components. The default Tailwind `slate` and `indigo` scales are remapped, so existing classes pick them up:
 *   slate  = neutral greys (50 panel ... 900 ink),  indigo = the single blue accent and its tints.
 * Status colours (emerald / amber / rose) stay muted.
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
        sand: v("sand"),
        cobalt: { DEFAULT: v("cobalt"), dark: v("cobalt-dark") },
        lavender: v("lavender"),
        slate: scale("slate", [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]),
        indigo: scale("indigo", [50, 100, 200, 300, 400, 500, 600, 700, 800, 900]),
        emerald: scale("emerald", [50, 100, 200, 500, 600, 700]),
        amber: scale("amber", [50, 100, 200, 500, 600, 700]),
        rose: scale("rose", [50, 100, 200, 500, 600, 700]),
      },
      borderColor: { DEFAULT: v("hairline") },
      boxShadow: { xs: "none" },
    },
  },
  plugins: [],
} satisfies Config;
