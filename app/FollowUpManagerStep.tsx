"use client";

import { useMemo, useState } from "react";
import { formatFollowUpStatus, type HumanFollowUpStatus } from "@/lib/ha-labels";
import { SIMULATED_REPLY_OPTIONS } from "@/lib/ha-scripts";
import type { AppSettingsRecord, LeadRecord, SimulatedReplyResult } from "@/lib/ha-types";

function statusTone(st: HumanFollowUpStatus) {
  if (st === "Replied") return "pill-ok";
  if (st === "Follow up today") return "pill-warn";
  if (st === "Follow up tomorrow" || st === "Waiting for a reply") return "pill-brand";
  if (st === "Do not contact") return "pill-bad";
  return "pill-neutral";
}

export default function FollowUpManagerStep({
  leads,
  settings,
  busyAction,
  simulatedReplies,
  onSendFollowUp,
  onRunDueFollowUps,
  onSimulateReply,
  onStopCadence,
  onOpenOutreach,
}: {
  leads: LeadRecord[];
  settings: AppSettingsRecord;
  busyAction: string | null;
  simulatedReplies: Record<string, SimulatedReplyResult>;
  onSendFollowUp: (leadId: string, step: 1 | 2) => Promise<void>;
  onRunDueFollowUps: () => Promise<void>;
  onSimulateReply: (leadId: string, replyOption: string) => Promise<void>;
  onStopCadence: (leadId: string) => Promise<void>;
  onOpenOutreach: (lead: LeadRecord) => void;
}) {
  const [filter, setFilter] = useState<"all" | HumanFollowUpStatus>("all");

  const annotated = useMemo(
    () => leads.map((l) => ({ lead: l, humanStatus: formatFollowUpStatus(l) })),
    [leads],
  );

  const filtered = useMemo(() => {
    if (filter === "all") return annotated;
    return annotated.filter((x) => x.humanStatus === filter);
  }, [annotated, filter]);

  if (leads.length === 0) {
    return (
      <div className="page">
        <div className="card p-12 text-center">
          <h2 className="text-lg font-semibold text-ink">No follow-ups scheduled yet</h2>
          <p className="mx-auto mt-1.5 max-w-md text-[13.5px] text-slate-600">
            Once you start contacting businesses, gentle Day {settings.followUpDay1} and Day {settings.followUpDay2} check-ins will appear here.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="page space-y-5">
      {/* Simple Filter Bar */}
      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              "all",
              "Follow up today",
              "Follow up tomorrow",
              "Waiting for a reply",
              "Replied",
              "No response",
              "Do not contact",
              "Ready to send",
            ] as const
          ).map((k) => {
            const count = k === "all" ? annotated.length : annotated.filter((x) => x.humanStatus === k).length;
            if (k !== "all" && count === 0) return null;
            return (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={`rounded-full px-3 py-1 text-[12.5px] font-medium transition ${
                  filter === k ? "bg-cobalt text-white" : "border bg-surface text-slate-600 hover:text-ink"
                }`}
              >
                {k === "all" ? `All (${count})` : `${k} (${count})`}
              </button>
            );
          })}
        </div>

        <button type="button" disabled={!!busyAction} onClick={onRunDueFollowUps} className="btn-accent px-4 py-2 text-[13px]">
          {busyAction === "followups" ? "Sending..." : "Send Due Follow-ups"}
        </button>
      </div>

      {/* Follow-Up Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead className="border-b bg-slate-50">
              <tr>
                <th className="px-4 py-3">Business &amp; Contact</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Check-in Progress</th>
                <th className="px-4 py-3">Record / Test Reply</th>
                <th className="px-4 py-3">Suggested Next Reply</th>
                <th className="px-4 py-3 text-right">Next Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filtered.map(({ lead: l, humanStatus }) => {
                const sim = simulatedReplies[l.id];
                const stopped =
                  humanStatus === "Replied" || humanStatus === "No response" || humanStatus === "Do not contact";
                const draftPreview = sim?.suggestedReply || l.replyDraftSuggested;
                return (
                  <tr key={l.id} className="align-top hover:bg-slate-50/70">
                    <td className="px-4 py-3.5">
                      <button onClick={() => onOpenOutreach(l)} className="font-semibold text-ink hover:text-cobalt hover:underline text-left">
                        {l.companyName}
                      </button>
                      <div className="text-[12px] text-slate-500">
                        {l.city} · {l.primaryName || "Phone or team contact"}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <span className={`pill ${statusTone(humanStatus)}`}>{humanStatus}</span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-[12px] text-slate-600 tabular-nums">
                      <div>First message: {l.emailSentAt || l.linkedinDmSentAt ? "Sent" : "Not sent yet"}</div>
                      <div>Day {settings.followUpDay1} check-in: {l.followUp1SentAt ? "Sent" : stopped ? "Stopped" : "Waiting"}</div>
                      <div>Day {settings.followUpDay2} final check-in: {l.followUp2SentAt ? "Sent" : stopped ? "Stopped" : "Waiting"}</div>
                    </td>
                    <td className="px-4 py-3.5">
                      <select
                        aria-label={`Test reply for ${l.companyName}`}
                        value={sim?.replyOption || l.replyOption || ""}
                        disabled={!!busyAction}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v) void onSimulateReply(l.id, v);
                        }}
                        className="w-48 rounded-xl border px-2.5 py-1.5 text-[12px]"
                      >
                        <option value="">Choose a reply outcome…</option>
                        {SIMULATED_REPLY_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="max-w-[260px] px-4 py-3.5">
                      {draftPreview ? (
                        <div className="line-clamp-3 whitespace-pre-line rounded-xl bg-emerald-50/70 p-2.5 text-[12px] text-emerald-900">
                          {draftPreview}
                        </div>
                      ) : (
                        <span className="text-[12px] text-slate-400">Drafts automatically if they reply</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right">
                      <div className="flex flex-col items-end gap-1.5">
                        {!stopped && l.cadenceStep === 0 && (
                          <button type="button" onClick={() => onOpenOutreach(l)} className="btn-accent px-3 py-1.5 text-[12px]">
                            Open Message
                          </button>
                        )}
                        {!stopped && l.cadenceStep === 1 && (
                          <button
                            type="button"
                            disabled={!!busyAction}
                            onClick={() => onSendFollowUp(l.id, 1)}
                            className="btn-accent px-3 py-1.5 text-[12px]"
                          >
                            Send Follow-up 1
                          </button>
                        )}
                        {!stopped && l.cadenceStep === 2 && (
                          <button
                            type="button"
                            disabled={!!busyAction}
                            onClick={() => onSendFollowUp(l.id, 2)}
                            className="btn-accent px-3 py-1.5 text-[12px]"
                          >
                            Send Final Follow-up
                          </button>
                        )}
                        {!stopped && (
                          <button
                            type="button"
                            disabled={!!busyAction}
                            onClick={() => onStopCadence(l.id)}
                            className="text-[11.5px] font-medium text-rose-700 hover:underline"
                          >
                            Stop follow-ups
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
