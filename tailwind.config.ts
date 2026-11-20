import type { Config } from "tailwindcss";

/**
 * Sortment design tokens, taken from sortment.ai:
 *   paper #FAF8F4 · sand #EFEBE4 · ink #17140F · text #3D3932 / #5F5A52 · hairline #E4DFD7
 *   cobalt #1D3CE0 (only accent) · tints: lavender #E3D7FF, mint #C8F2DC, butter #FFF1A8, peach #FFD8C2
 * The default Tailwind `slate` and `indigo` scales are remapped so every existing class picks up the warm palette:
 *   slate  = warm neutrals (50 paper ... 900 ink),  indigo = cobalt + lavender tints.
 * Status colors (emerald / amber / rose) are tuned warmer and darker for readable contrast.
 */
export default {
  content: ["./app/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      colors: {
        ink: "#17140F",
        body: "#3D3932",
        meta: "#6F695F",
        canvas: "#FAF8F4",
        sand: "#EFEBE4",
        cobalt: { DEFAULT: "#1D3CE0", dark: "#172FB3" },
        lavender: "#E3D7FF",
        slate: {
          50: "#FAF8F4", 100: "#F4F1EB", 200: "#E4DFD7", 300: "#D6D0C5", 400: "#A9A297",
          500: "#6F695F", 600: "#5F5A52", 700: "#3D3932", 800: "#2A2722", 900: "#17140F", 950: "#0E0C09",
        },
        indigo: {
          50: "#F3EEFF", 100: "#E3D7FF", 200: "#D2C2FF", 300: "#B8A2FF", 400: "#8D74F5",
          500: "#4E63EA", 600: "#1D3CE0", 700: "#172FB3", 800: "#12268F", 900: "#0E1D6E",
        },
        emerald: { 50: "#EAF8F0", 100: "#C8F2DC", 200: "#B5E5CB", 500: "#2E9E6B", 600: "#17794F", 700: "#126040" },
        amber: { 50: "#FFF8DC", 100: "#FFF1A8", 200: "#F2DD85", 500: "#D9A406", 600: "#946400", 700: "#7A5200" },
        rose: { 50: "#FFF0E8", 100: "#FFD8C2", 200: "#FBC4A8", 500: "#D9573B", 600: "#B83A22", 700: "#942E1B" },
      },
      borderColor: { DEFAULT: "#E4DFD7" },
      boxShadow: { xs: "0 1px 2px 0 rgb(23 20 15 / 0.05)" },
    },
  },
  plugins: [],
} satisfies Config;
