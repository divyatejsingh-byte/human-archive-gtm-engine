export type StepId =
  | "overview"
  | "runner"
  | "leads"
  | "outreach"
  | "followups"
  | "verification"
  | "analytics"
  | "history"
  | "settings";

export const STEPS: {
  id: StepId;
  n: string;
  label: string;
  hint: string;
  title: string;
  lead: string;
  group: "command" | "execution" | "governance";
}[] = [
  {
    id: "overview",
    n: "01",
    label: "Overview",
    hint: "What needs attention today",
    title: "Overview",
    lead: "See which businesses to contact next, which details need a quick check, and how your outreach is going.",
    group: "command",
  },
  {
    id: "runner",
    n: "02",
    label: "Find Businesses",
    hint: "Search by type & city",
    title: "Find Businesses",
    lead: "Tell us what kind of businesses you want to work with and which cities to search. We will find real local businesses and check their details.",
    group: "command",
  },
  {
    id: "leads",
    n: "03",
    label: "Businesses",
    hint: "Shortlist & spreadsheet",
    title: "Businesses",
    lead: "Compare businesses side by side, check how good a match each one is, and download your 15-column spreadsheet.",
    group: "execution",
  },
  {
    id: "outreach",
    n: "04",
    label: "Contact Businesses",
    hint: "Email, WhatsApp & LinkedIn",
    title: "Contact Businesses",
    lead: "Review suggested emails, WhatsApp notes, LinkedIn messages, and phone scripts before sending anything.",
    group: "execution",
  },
  {
    id: "followups",
    n: "05",
    label: "Follow-ups",
    hint: "Check-ins & replies",
    title: "People to Follow Up With",
    lead: "Keep track of who needs a gentle reminder today, who has replied, and who should not be contacted.",
    group: "execution",
  },
  {
    id: "verification",
    n: "06",
    label: "Check Details",
    hint: "Review & confirm info",
    title: "Check the Information",
    lead: "Businesses with missing contacts or unconfirmed details appear at the top so your team can verify them before reaching out.",
    group: "governance",
  },
  {
    id: "analytics",
    n: "07",
    label: "Progress",
    hint: "Replies & results",
    title: "Progress",
    lead: "A simple view of how many businesses were found, confirmed, contacted, and replied.",
    group: "governance",
  },
  {
    id: "history",
    n: "08",
    label: "Previous Searches",
    hint: "Open or compare searches",
    title: "Previous Searches",
    lead: "Reopen any earlier search, try again if part of a search didn't finish, or compare two searches side by side.",
    group: "governance",
  },
  {
    id: "settings",
    n: "09",
    label: "Settings",
    hint: "Preferences & connections",
    title: "Settings",
    lead: "Check connection status, adjust team-size minimums and hour estimates, and manage safe test mode.",
    group: "governance",
  },
];

export const stepOf = (id: StepId) => STEPS.find((s) => s.id === id) ?? STEPS[0];
export const isStepId = (v: string): v is StepId => STEPS.some((s) => s.id === v);
