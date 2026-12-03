"use client";

import { useEffect, useMemo, useState } from "react";
import { companyInitials, formatContactStatusLabel, formatFollowUpStatus, formatReadinessLabel } from "@/lib/ha-labels";
import { buildFullOutreachKit, SIMULATED_REPLY_OPTIONS } from "@/lib/ha-scripts";
import type { AppSettingsRecord, LeadRecord, SimulatedReplyResult } from "@/lib/ha-types";
import type { ApiStatus } from "./TopBar";

function outreachBadge(lead: LeadRecord) {
  const label = formatFollowUpStatus(lead);
  if (label === "Replied") return { cls: "pill-ok", text: "Replied" };
  if (label === "Do not contact") return { cls: "pill-bad", text: "Do not contact" };
  if (label === "No response") return { cls: "pill-neutral", text: "No response" };
  if (label === "Follow up today") return { cls: "pill-warn", text: "Follow up today" };
  if (label === "Follow up tomorrow" || label === "Waiting for a reply") return { cls: "pill-brand", text: label };
  if (lead.emailSentAt || lead.linkedinDmSentAt || lead.pipelineStage === "contacted") return { cls: "pill-brand", text: "Contacted" };
  return { cls: "pill-neutral", text: "Ready to review" };
}

export default function OutreachCadenceStep({
  demo,
  leads,
  settings,
  selectedId,
  onSelect,
  status,
  busyAction,
  simulatedReplies,
  onSaveDraft,
  onSendEmail,
  onSendLinkedinDm,
  onSendFollowUp,
  onRunDueFollowUps,
  onMarkContacted,
  onMarkReplied,
  onSimulateReply,
  onInspectLead,
  onNotify,
  onGoPipeline,
}: {
  demo: boolean;
  leads: LeadRecord[];
  settings: AppSettingsRecord;
  selectedId: string | null;
  onSelect: (id: string) => void;
  status: ApiStatus | null;
  busyAction: string | null;
  simulatedReplies: Record<string, SimulatedReplyResult>;
  onSaveDraft: (leadId: string, subject: string, body: string) => Promise<void>;
  onSendEmail: (leadId: string, subject: string, body: string) => Promise<void>;
  onSendLinkedinDm: (leadId: string, message: string) => Promise<void>;
  onSendFollowUp: (leadId: string, step: 1 | 2) => Promise<void>;
  onRunDueFollowUps: () => Promise<void>;
  onMarkContacted?: (lead: LeadRecord) => Promise<void> | void;
  onMarkReplied: (leadId: string) => Promise<void>;
  onSimulateReply: (leadId: string, replyOption: string) => Promise<void>;
  onInspectLead: (lead: LeadRecord) => void;
  onNotify: (msg: string, err?: boolean) => void;
  onGoPipeline: () => void;
}) {
  const activeLead = leads.find((l) => l.id === selectedId) ?? leads[0] ?? null;
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [search, setSearch] = useState("");
  const [assetTab, setAssetTab] = useState<"email" | "whatsapp" | "linkedin" | "phone">("email");
  const [replyDraft, setReplyDraft] = useState("");

  useEffect(() => {
    if (activeLead) {
      setSubject(activeLead.outreachSubject || `1–2 day paid recording at ${activeLead.companyName} (${activeLead.city})`);
      setBody(activeLead.openingOutreach || "");
    }
  }, [activeLead?.id, activeLead?.outreachSubject, activeLead?.openingOutreach]);

  const activeSimReply = activeLead ? simulatedReplies[activeLead.id] : undefined;
  useEffect(() => {
    if (activeSimReply) {
      setReplyDraft(activeSimReply.suggestedReply);
    } else if (activeLead?.replyDraftSuggested) {
      setReplyDraft(activeLead.replyDraftSuggested);
    } else {
      setReplyDraft("");
    }
  }, [activeLead?.id, activeSimReply?.suggestedReply, activeLead?.replyDraftSuggested]);

  const kit = useMemo(() => {
    if (!activeLead) return null;
    return buildFullOutreachKit(
      {
        companyName: activeLead.companyName,
        city: activeLead.city,
        businessType: activeLead.businessType,
        handsOnWork: activeLead.handsOnWork,
        primaryName: activeLead.primaryName,
        primaryTitle: activeLead.primaryTitle,
        businessStructure: activeLead.businessStructure,
        estimatedRecordingHours: activeLead.estimatedRecordingHours,
        estimatedSitePayoutINR: activeLead.estimatedSitePayoutINR,
      },
      settings,
    );
  }, [activeLead, settings]);

  if (!activeLead || !kit) {
    return (
      <div className="page">
        <div className="card p-12 text-center">
          <h2 className="text-lg font-semibold text-ink">No businesses ready to contact yet</h2>
          <p className="mx-auto mt-1.5 max-w-md text-[13.5px] text-slate-600">
            Find businesses first, or open your Businesses list to pick who you want to message.
          </p>
          <button onClick={onGoPipeline} className="btn-accent mt-5 px-5 py-2 text-[13.5px]">
            Open Businesses →
          </button>
        </div>
      </div>
    );
  }

  const filteredLeads = leads.filter(
    (l) =>
      !search.trim() ||
      l.companyName.toLowerCase().includes(search.trim().toLowerCase()) ||
      l.city.toLowerCase().includes(search.trim().toLowerCase()),
  );

  const safeDemo = demo ? true : (status?.safeDemoMode ?? true) || settings.safeDemoModeUi;
  const demoRecipient = status?.demoRecipientEmail || "divyatej_singh@pg27.mesaschool.co";
  const demoWhatsapp = (status?.demoWhatsappNumber || "").replace(/[^0-9]/g, "");
  const daily = status?.daily ?? { emailsToday: 0, emailCap: settings.dailyEmailCap, dmsToday: 0, dmCap: settings.dailyDmCap };
  const isStopped =
    activeLead.humanDisqualified ||
    activeLead.readinessClass === "DISQUALIFIED" ||
    activeLead.cadenceStatus === "replied" ||
    activeLead.cadenceStatus === "completed" ||
    activeLead.cadenceStatus === "stopped";
  const isContacted = !!activeLead.emailSentAt || !!activeLead.linkedinDmSentAt || activeLead.pipelineStage === "contacted";
  const dirty = body !== activeLead.openingOutreach || subject !== (activeLead.outreachSubject || "");

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify(`Copied ${label}.`);
    } catch {
      onNotify(`Could not access clipboard — please copy the text manually.`, true);
    }
  };

  const handleLaunchWhatsapp = async () => {
    const safeText = safeDemo
      ? `[TEST MESSAGE — Intended for: ${activeLead.primaryName || activeLead.companyName}]\n\n${kit.whatsappMessage}`
      : kit.whatsappMessage;

    if (safeDemo) {
      if (demoWhatsapp) {
        window.open(`https://wa.me/${demoWhatsapp}?text=${encodeURIComponent(safeText)}`, "_blank", "noopener,noreferrer");
        onNotify(`Safe Test Mode: Opened WhatsApp test message to your test number.`);
        return;
      }
      await handleCopyText(safeText, "WhatsApp message");
      return;
    }

    const cleanPhone = (activeLead.phone || "").replace(/[^0-9]/g, "");
    if (cleanPhone.length >= 10) {
      const targetPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
      window.open(`https://wa.me/${targetPhone}?text=${encodeURIComponent(safeText)}`, "_blank", "noopener,noreferrer");
      onNotify(`Opened WhatsApp for ${activeLead.companyName}.`);
    } else {
      await handleCopyText(safeText, "WhatsApp message");
    }
  };

  const currentMessageToCopy =
    assetTab === "email"
      ? `Subject: ${subject}\n\n${body}`
      : assetTab === "whatsapp"
        ? kit.whatsappMessage
        : assetTab === "linkedin"
          ? kit.linkedinDm
          : kit.phoneScript.join("\n");

  return (
    <div className="page space-y-5">
      {/* Calm Safe Test Mode Notice */}
      <div className="card flex flex-wrap items-center justify-between gap-3 border-amber-200/80 bg-amber-50/70 px-4 py-3 text-[13px]">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`pill ${safeDemo ? "pill-warn" : "pill-ok"}`}>
            {safeDemo ? "Safe Test Mode On" : "Direct Sending On"}
          </span>
          <span className="text-slate-700">
            {safeDemo
              ? `Test emails go only to ${demoRecipient}. Real businesses will never be contacted from here.`
              : "Messages send directly to the confirmed contact."}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="tabular-nums text-[12px] text-slate-600">
            Sent today: <b>{daily.emailsToday}/{daily.emailCap}</b> emails · <b>{daily.dmsToday}/{daily.dmCap}</b> LinkedIn
          </span>
          <button type="button" disabled={!!busyAction} onClick={onRunDueFollowUps} className="btn-secondary px-3 py-1.5 text-[12px]">
            {busyAction === "followups" ? "Checking..." : "Send Due Follow-ups"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left List */}
        <aside className="card flex max-h-[780px] flex-col overflow-hidden lg:col-span-4">
          <div className="border-b p-3">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search businesses..."
              className="w-full rounded-xl border px-3 py-1.5 text-[13px]"
            />
          </div>
          <div className="divide-y overflow-y-auto">
            {filteredLeads.map((l) => {
              const selected = l.id === activeLead.id;
              const badge = outreachBadge(l);
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => onSelect(l.id)}
                  className={`flex w-full items-center gap-3 px-4 py-3 text-left transition ${selected ? "bg-tint/80" : "hover:bg-slate-50"}`}
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[11px] font-semibold text-ink">
                    {companyInitials(l.companyName)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13.5px] font-semibold text-ink">{l.companyName}</div>
                    <div className="mt-0.5 flex items-center justify-between gap-2 text-[11.5px] text-slate-500">
                      <span className="truncate">{l.city}</span>
                      <span className={`pill ${badge.cls} !text-[10.5px]`}>{badge.text}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Right Clean Outreach Workspace */}
        <section className="space-y-5 lg:col-span-8">
          <div className="card p-5 sm:p-6 space-y-5">
            {/* Who, Role, Why */}
            <div className="border-b pb-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <button
                    onClick={() => onInspectLead(activeLead)}
                    className="text-left text-xl font-semibold text-ink hover:text-cobalt hover:underline"
                  >
                    {activeLead.companyName}
                  </button>
                  <div className="mt-0.5 text-[13px] text-slate-500">
                    {activeLead.city} · {formatReadinessLabel(activeLead.readinessClass)}
                  </div>
                </div>
                <span className={`pill ${outreachBadge(activeLead).cls}`}>{outreachBadge(activeLead).text}</span>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl bg-slate-50/80 p-3.5 text-[13px] sm:grid-cols-3">
                <div>
                  <div className="text-[11.5px] font-medium text-slate-400">Who we are contacting</div>
                  <div className="mt-0.5 font-medium text-ink break-words">
                    {activeLead.primaryName || "No named person yet"}
                  </div>
                  <div className="text-[11.5px] text-slate-500">{formatContactStatusLabel(activeLead.primaryVerifyStatus)}</div>
                </div>
                <div>
                  <div className="text-[11.5px] font-medium text-slate-400">Their role</div>
                  <div className="mt-0.5 font-medium text-ink">
                    {activeLead.primaryTitle || "Workshop owner / Manager"}
                  </div>
                  <div className="text-[11.5px] text-slate-500 truncate">{activeLead.primaryEmail || activeLead.phone || "No email or phone"}</div>
                </div>
                <div>
                  <div className="text-[11.5px] font-medium text-slate-400">Why we are approaching them</div>
                  <p className="mt-0.5 text-[12.5px] text-slate-700 line-clamp-2">{activeLead.whyThisCompany}</p>
                </div>
              </div>
            </div>

            {/* Channel Tabs */}
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["email", "Suggested Email"],
                  ["whatsapp", "WhatsApp Message"],
                  ["linkedin", "LinkedIn Message"],
                  ["phone", "Phone Intro & Follow-ups"],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setAssetTab(k)}
                  className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition ${
                    assetTab === k ? "bg-cobalt text-white" : "border bg-surface text-slate-600 hover:text-ink"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {assetTab === "email" && (
              <div className="space-y-3">
                <label className="block text-[12.5px] font-medium text-ink">
                  Email Subject
                  <input type="text" value={subject} onChange={(e) => setSubject(e.target.value)} className="mt-1 w-full rounded-xl border px-3.5 py-2 text-[13.5px]" />
                </label>
                <label className="block text-[12.5px] font-medium text-ink">
                  Suggested Email
                  <textarea rows={7} value={body} onChange={(e) => setBody(e.target.value)} className="mt-1 w-full rounded-xl border px-3.5 py-2.5 text-[13.5px] leading-relaxed" />
                </label>
              </div>
            )}

            {assetTab === "whatsapp" && (
              <div className="space-y-3">
                <div className="rounded-xl border bg-slate-50/70 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[12.5px] font-semibold text-ink">Suggested WhatsApp Message</div>
                    <button type="button" onClick={handleLaunchWhatsapp} className="btn-accent px-3.5 py-1.5 text-[12.5px]">
                      Open WhatsApp
                    </button>
                  </div>
                  <pre className="mt-2.5 whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-ink">{kit.whatsappMessage}</pre>
                </div>
              </div>
            )}

            {assetTab === "linkedin" && (
              <div className="space-y-3">
                <div className="rounded-xl border bg-slate-50/70 p-4">
                  <div className="flex items-center justify-between">
                    <div className="text-[12.5px] font-semibold text-ink">Short Connection Note ({kit.linkedinConnectionNote.length}/300 chars)</div>
                    <button type="button" onClick={() => handleCopyText(kit.linkedinConnectionNote, "connection note")} className="text-[12px] font-medium text-cobalt hover:underline">
                      Copy Message
                    </button>
                  </div>
                  <p className="mt-1.5 text-[13px] text-slate-700">{kit.linkedinConnectionNote}</p>
                </div>
                <div className="rounded-xl border bg-slate-50/70 p-4">
                  <div className="flex items-center justify-between">
                    <div className="text-[12.5px] font-semibold text-ink">Suggested LinkedIn Message</div>
                    <button
                      type="button"
                      disabled={isStopped || !!activeLead.linkedinDmSentAt || !!busyAction}
                      onClick={() => onSendLinkedinDm(activeLead.id, kit.linkedinDm)}
                      className="btn-secondary px-3 py-1 text-[12px]"
                    >
                      {activeLead.linkedinDmSentAt ? "Sent ✓" : safeDemo ? "Log Test LinkedIn Message" : "Send LinkedIn Message"}
                    </button>
                  </div>
                  <pre className="mt-2 whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-ink">{kit.linkedinDm}</pre>
                </div>
              </div>
            )}

            {assetTab === "phone" && (
              <div className="space-y-3">
                <div className="rounded-xl border bg-slate-50/70 p-4">
                  <div className="text-[12.5px] font-semibold text-ink">
                    Suggested 30-Second Phone Intro · {activeLead.phone || "Confirm phone number first"}
                  </div>
                  <ul className="mt-2 space-y-1.5 text-[13px] text-slate-700">
                    {kit.phoneScript.map((b, i) => (
                      <li key={i}>• {b}</li>
                    ))}
                  </ul>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-semibold text-ink">First Follow-up (Day {settings.followUpDay1})</span>
                      {!isStopped && !activeLead.followUp1SentAt && (
                        <button type="button" disabled={!!busyAction} onClick={() => onSendFollowUp(activeLead.id, 1)} className="text-[11.5px] font-medium text-cobalt hover:underline">
                          Send follow-up
                        </button>
                      )}
                    </div>
                    <pre className="mt-1.5 whitespace-pre-wrap font-sans text-[12px] text-slate-600">{kit.followUpDay3}</pre>
                  </div>
                  <div className="rounded-xl border p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-semibold text-ink">Second Follow-up (Day {settings.followUpDay2})</span>
                      {!isStopped && !activeLead.followUp2SentAt && (
                        <button type="button" disabled={!!busyAction} onClick={() => onSendFollowUp(activeLead.id, 2)} className="text-[11.5px] font-medium text-cobalt hover:underline">
                          Send follow-up
                        </button>
                      )}
                    </div>
                    <pre className="mt-1.5 whitespace-pre-wrap font-sans text-[12px] text-slate-600">{kit.followUpDay6}</pre>
                  </div>
                </div>
              </div>
            )}

            {/* Simple Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t pt-4">
              <div className="flex flex-wrap items-center gap-2">
                {dirty && (
                  <button
                    type="button"
                    disabled={!!busyAction}
                    onClick={() => onSaveDraft(activeLead.id, subject, body)}
                    className="btn-secondary px-3.5 py-2 text-[12.5px]"
                  >
                    Save Message
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleCopyText(currentMessageToCopy, "message")}
                  className="btn-secondary px-3.5 py-2 text-[12.5px]"
                >
                  Copy Message
                </button>
                {onMarkContacted && (
                  <button
                    type="button"
                    disabled={isContacted || isStopped || !!busyAction}
                    onClick={() => onMarkContacted(activeLead)}
                    className="btn-secondary px-3.5 py-2 text-[12.5px]"
                  >
                    {isContacted ? "Marked as Contacted ✓" : "Mark as Contacted"}
                  </button>
                )}
                <button
                  type="button"
                  disabled={isStopped || !!busyAction}
                  onClick={() => onMarkReplied(activeLead.id)}
                  className="btn-secondary px-3.5 py-2 text-[12.5px]"
                >
                  Mark as Replied
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isStopped || !!activeLead.emailSentAt || !!busyAction}
                  onClick={() => onSendEmail(activeLead.id, subject, body)}
                  className="btn-accent px-4 py-2 text-[13px]"
                >
                  {activeLead.emailSentAt
                    ? "Email Sent ✓"
                    : busyAction === "email"
                      ? "Sending..."
                      : safeDemo
                        ? "Send Test Email"
                        : "Send Email"}
                </button>
              </div>
            </div>
          </div>

          {/* Reply Tester & Message History */}
          <div className="card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-[14px] font-semibold text-ink">Replies &amp; Activity</h3>
                <p className="text-[12.5px] text-slate-500">
                  Any reply automatically stops scheduled follow-up reminders.
                </p>
              </div>
              <select
                aria-label={`Test a reply for ${activeLead.companyName}`}
                value={activeSimReply?.replyOption || activeLead.replyOption || ""}
                disabled={!!busyAction}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val) void onSimulateReply(activeLead.id, val);
                }}
                className="rounded-xl border px-3 py-1.5 text-[12.5px]"
              >
                <option value="">Test a sample reply…</option>
                {SIMULATED_REPLY_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            {(activeSimReply || activeLead.replyDraftSuggested) && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="pill pill-ok">Follow-ups stopped automatically</span>
                  <span className="text-[12px] text-emerald-900">Sample reply: “{activeSimReply?.replyOption || activeLead.replyOption}”</span>
                </div>
                <textarea
                  rows={3}
                  value={replyDraft}
                  onChange={(e) => setReplyDraft(e.target.value)}
                  className="w-full rounded-xl border border-emerald-200 bg-surface px-3 py-2 text-[13px]"
                />
                <div className="flex justify-end">
                  <button type="button" onClick={() => handleCopyText(replyDraft, "suggested reply")} className="btn-secondary px-3 py-1 text-[12px]">
                    Copy Suggested Reply
                  </button>
                </div>
              </div>
            )}

            {activeLead.outreachLogs.length === 0 ? (
              <p className="text-[12.5px] text-slate-500">Nothing sent yet — messages above are still drafts.</p>
            ) : (
              <ul className="space-y-2">
                {activeLead.outreachLogs.map((log, i) => (
                  <li key={log.at + i} className="rounded-xl border bg-slate-50/70 px-3 py-2 text-[12px]">
                    <div className="flex justify-between font-medium text-ink">
                      <span>{log.channel}</span>
                      <span className="text-[11px] text-slate-500">{new Date(log.at).toLocaleString()}</span>
                    </div>
                    <div className="text-slate-600">{log.note}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
