export type StepId = "overview" | "icp" | "market" | "pipeline" | "outreach" | "events" | "partners";

/** The go-to-market process, in order. Every screen sits inside this sequence. */
export const STEPS: { id: StepId; n: string | null; label: string; hint: string }[] = [
  { id: "overview", n: null, label: "Overview", hint: "Where things stand" },
  { id: "icp", n: "01", label: "Define ICP", hint: "Who we sell to" },
  { id: "market", n: "02", label: "Market & Competitors", hint: "Sector story, rival weaknesses, whitespace" },
  { id: "pipeline", n: "03", label: "Target Pipeline", hint: "Scored companies and next actions" },
  { id: "outreach", n: "04", label: "Direct Outreach", hint: "Email composer, structure and sources" },
  { id: "events", n: "05", label: "Events & Seminars", hint: "P1, P2, P3 conferences, CLEs and journals" },
  { id: "partners", n: "06", label: "Channel Partners", hint: "Integrators and agency co-sell" },
];

export const stepOf = (id: StepId) => STEPS.find((s) => s.id === id)!;
export const isStepId = (v: string): v is StepId => STEPS.some((s) => s.id === v);
