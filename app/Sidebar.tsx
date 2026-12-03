"use client";
import { STEPS, type StepId } from "./steps";

function StepIcon({ id, active }: { id: StepId; active: boolean }) {
  const cls = active ? "text-cobalt" : "text-slate-400 group-hover:text-slate-600";
  const common = {
    width: 16,
    height: 16,
    viewBox: "0 0 20 20",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.65,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className: `shrink-0 transition-colors ${cls}`,
    "aria-hidden": true,
  };

  switch (id) {
    case "overview":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="6" height="6" rx="1.5" />
          <rect x="11" y="3" width="6" height="6" rx="1.5" />
          <rect x="3" y="11" width="6" height="6" rx="1.5" />
          <rect x="11" y="11" width="6" height="6" rx="1.5" />
        </svg>
      );
    case "runner":
      return (
        <svg {...common}>
          <circle cx="9" cy="9" r="5.5" />
          <path d="M13.5 13.5L17 17" />
        </svg>
      );
    case "leads":
      return (
        <svg {...common}>
          <rect x="3" y="4" width="14" height="12" rx="2" />
          <path d="M3 8.5h14M8.5 8.5V16" />
        </svg>
      );
    case "outreach":
      return (
        <svg {...common}>
          <rect x="2.5" y="4.5" width="15" height="11" rx="2" />
          <path d="M3.5 6l6.5 4.5L16.5 6" />
        </svg>
      );
    case "followups":
      return (
        <svg {...common}>
          <circle cx="10" cy="10" r="7" />
          <path d="M10 6.5V10l2.5 1.5" />
        </svg>
      );
    case "verification":
      return (
        <svg {...common}>
          <path d="M10 2.8l6 2.4v4.6c0 3.7-2.6 6.4-6 7.4-3.4-1-6-3.7-6-7.4V5.2l6-2.4z" />
          <path d="M7.5 10l1.8 1.8 3.4-3.4" />
        </svg>
      );
    case "analytics":
      return (
        <svg {...common}>
          <path d="M4 15.5h12M6.5 15.5V10M10 15.5V6.5M13.5 15.5V12" />
        </svg>
      );
    case "history":
      return (
        <svg {...common}>
          <path d="M4 10a6 6 0 1 0 1.8-4.3L4 7.5M4 4v3.5h3.5" />
        </svg>
      );
    case "settings":
      return (
        <svg {...common}>
          <circle cx="10" cy="10" r="2.6" />
          <path d="M10 3.2v1.6M10 15.2v1.6M3.2 10h1.6M15.2 10h1.6M5.2 5.2l1.1 1.1M13.7 13.7l1.1 1.1M14.8 5.2l-1.1 1.1M6.3 13.7l-1.1 1.1" />
        </svg>
      );
  }
}

export default function Sidebar({
  step,
  onStep,
  leadCount,
  verificationAlertCount,
  followUpCount,
  checkedCount,
  sentCount,
  className = "",
}: {
  step: StepId;
  onStep: (s: StepId) => void;
  leadCount: number;
  verificationAlertCount: number;
  followUpCount: number;
  checkedCount: number;
  sentCount: number;
  className?: string;
}) {
  const badgeFor = (id: StepId) => {
    if (id === "leads" && leadCount > 0) return `${leadCount}`;
    if (id === "outreach" && sentCount > 0) return `${sentCount}`;
    if (id === "followups" && followUpCount > 0) return `${followUpCount}`;
    if (id === "verification" && verificationAlertCount > 0) return `${verificationAlertCount}`;
    return null;
  };

  const groups: { key: "command" | "execution" | "governance"; label: string }[] = [
    { key: "command", label: "Start" },
    { key: "execution", label: "Outreach" },
    { key: "governance", label: "Review & Tools" },
  ];

  return (
    <nav aria-label="Main navigation" className={`flex w-60 shrink-0 flex-col border-r bg-sidebar px-3 py-4 overflow-y-auto ${className}`}>
      {groups.map((grp, gi) => (
        <div key={grp.key} className={gi > 0 ? "mt-5" : ""}>
          <div className="eyebrow mb-1.5 px-2.5">{grp.label}</div>
          <div className="space-y-0.5">
            {STEPS.filter((s) => s.group === grp.key).map((s) => {
              const active = s.id === step;
              const badge = badgeFor(s.id);
              return (
                <button
                  key={s.id}
                  onClick={() => onStep(s.id)}
                  aria-current={active ? "page" : undefined}
                  title={s.hint}
                  className={`group flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
                    active
                      ? "bg-surface text-ink shadow-[0_1px_2px_rgba(24,27,25,0.05)] ring-1 ring-slate-200/90"
                      : "text-slate-600 hover:bg-surface/65 hover:text-ink"
                  }`}
                >
                  <StepIcon id={s.id} active={active} />
                  <span className={`min-w-0 flex-1 truncate text-[13.5px] ${active ? "font-semibold text-ink" : "font-medium"}`}>
                    {s.label}
                  </span>
                  {badge && (
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 tabular-nums text-[11px] font-medium ${
                        s.id === "verification"
                          ? "bg-amber-100 text-amber-800"
                          : active
                            ? "bg-tint text-cobalt"
                            : "bg-slate-200/70 text-slate-600"
                      }`}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}

      <div className="mt-auto pt-5">
        <div className="rounded-xl border border-slate-200/80 bg-surface/75 p-3 text-[12px] text-slate-600">
          <div className="eyebrow mb-2">Current List</div>
          <div className="space-y-1.5 tabular-nums">
            <div className="flex items-center justify-between">
              <span>Businesses</span>
              <span className="font-semibold text-ink">{leadCount}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Checked by team</span>
              <span className="font-semibold text-emerald-700">
                {checkedCount}/{leadCount}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Contacted</span>
              <span className="font-semibold text-cobalt">{sentCount}</span>
            </div>
          </div>
        </div>
      </div>
    </nav>
  );
}
