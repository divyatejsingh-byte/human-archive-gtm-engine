export type StepId = "overview" | "icp" | "market" | "pipeline" | "outreach" | "events" | "partners";

/** The go-to-market process, in order. Each step has its own colour (see [data-step] in globals.css) and a plain-language title and line. */
export const STEPS: { id: StepId; n: string | null; label: string; hint: string; title: string; lead: string }[] = [
  { id: "overview", n: null, label: "Overview", hint: "Where things stand", title: "Welcome back", lead: "Work through the six steps in order. Nothing is sent until you approve it." },
  { id: "icp", n: "01", label: "Define ICP", hint: "Who you sell to", title: "Who do you want to reach?", lead: "Describe your ideal customer in your own words. We turn it into rules that find and score companies for you." },
  { id: "market", n: "02", label: "Market & Competitors", hint: "Your market and rivals", title: "Know your market", lead: "What is changing for your customers, who else sells to them, and where you can stand out." },
  { id: "pipeline", n: "03", label: "Target Pipeline", hint: "Companies worth contacting", title: "Companies worth contacting", lead: "Every company is scored against your audience. Pick who to write to next." },
  { id: "outreach", n: "04", label: "Direct Outreach", hint: "Write and approve emails", title: "Write and approve your emails", lead: "Read, tweak and approve each email. Nothing goes out until you say so." },
  { id: "events", n: "05", label: "Events & Seminars", hint: "Where to meet them", title: "Where to meet your customers", lead: "Conferences, seminars and webinars ranked by how well they fit your audience." },
  { id: "partners", n: "06", label: "Channel Partners", hint: "Agencies that can co-sell", title: "Partners who can bring you customers", lead: "Agencies and consultants that already serve your customers and could recommend you." },
];

export const stepOf = (id: StepId) => STEPS.find((s) => s.id === id)!;
export const isStepId = (v: string): v is StepId => STEPS.some((s) => s.id === v);
