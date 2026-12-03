"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { DEFAULT_APP_SETTINGS } from "@/config/human-archive";
import type {
  AnalyticsSummary,
  ApiUsageReport,
  AppSettingsRecord,
  DiscoveryRunRecord,
  IntegrationHealthItem,
  LearnedRuleRecord,
  LeadRecord,
  RejectedLeadRecord,
  SimulatedReplyResult,
} from "@/lib/ha-types";
import AnalyticsStep from "./AnalyticsStep";
import { DemoContext } from "./demo-context";
import DiscoveryRunnerStep, {
  INITIAL_PIPELINE_STEPS,
  type AgentRunParams,
  type PipelineStepProgress,
} from "./DiscoveryRunnerStep";
import FollowUpManagerStep from "./FollowUpManagerStep";
import Frame from "./Frame";
import LeadDetailPanel, { type LeadDetailTab } from "./LeadDetailPanel";
import OutreachCadenceStep from "./OutreachCadenceStep";
import OverviewStep from "./OverviewStep";
import RankedPipelineStep from "./RankedPipelineStep";
import RunHistoryStep from "./RunHistoryStep";
import SettingsStep from "./SettingsStep";
import type { StepId } from "./steps";
import type { ApiStatus, Mode } from "./TopBar";
import VerificationCentreStep from "./VerificationCentreStep";

const EMPTY_ANALYTICS: AnalyticsSummary = {
  discovered: 0,
  duplicatesRemoved: 0,
  qualified: 0,
  disqualified: 0,
  verifiedBusinesses: 0,
  verifiedDecisionMakers: 0,
  verifiedEmails: 0,
  highConfidenceLeads: 0,
  outreachReadyLeads: 0,
  messagesSent: 0,
  messagesFailed: 0,
  repliesReceived: 0,
  interestedProspects: 0,
  followUpsScheduled: 0,
  needsHumanIntervention: 0,
  funnel: [],
};

export default function LiveWorkspace({
  step,
  setStep,
  onMode,
  onLanding,
  me,
  onSignOut,
}: {
  step: StepId;
  setStep: (s: StepId) => void;
  onMode: (m: Mode) => void;
  onLanding?: () => void;
  me: string | null;
  onSignOut: () => void;
}) {
  const [leads, setLeads] = useState<LeadRecord[]>([]);
  const [rejectedLeads, setRejectedLeads] = useState<RejectedLeadRecord[]>([]);
  const [runs, setRuns] = useState<DiscoveryRunRecord[]>([]);
  const [settings, setSettings] = useState<AppSettingsRecord>({ ...DEFAULT_APP_SETTINGS });
  const [analytics, setAnalytics] = useState<AnalyticsSummary>(EMPTY_ANALYTICS);
  const [status, setStatus] = useState<ApiStatus | null>(null);
  const [telemetry, setTelemetry] = useState<ApiUsageReport | null>(null);
  const [health, setHealth] = useState<IntegrationHealthItem[]>([]);
  const [learnedRules, setLearnedRules] = useState<LearnedRuleRecord[]>([]);
  const [busyRuleId, setBusyRuleId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [inspectedLeadId, setInspectedLeadId] = useState<string | null>(null);
  const [inspectedTab, setInspectedTab] = useState<LeadDetailTab>("intel");
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [simulatedReplies, setSimulatedReplies] = useState<Record<string, SimulatedReplyResult>>({});
  const [running, setRunning] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [pipelineSteps, setPipelineSteps] = useState<PipelineStepProgress[]>(INITIAL_PIPELINE_STEPS);
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(t);
  }, [toast]);

  const loadAll = useCallback(async (runIdOverride?: string | null) => {
    try {
      const targetRunId = runIdOverride === undefined ? activeRunId : runIdOverride;
      const qs = targetRunId ? `?runId=${encodeURIComponent(targetRunId)}` : "";
      const [lr, sr, tr, hr] = await Promise.all([
        fetch(`/api/leads${qs}`, { cache: "no-store" }),
        fetch("/api/status", { cache: "no-store" }),
        fetch(`/api/telemetry${qs}`, { cache: "no-store" }),
        fetch("/api/health", { cache: "no-store" }),
      ]);
      if (lr.status === 401) {
        window.location.href = "/login";
        return;
      }
      if (lr.ok) {
        const data = await lr.json();
        setLeads(data.leads ?? []);
        setRejectedLeads(data.rejectedLeads ?? []);
        setRuns(data.runs ?? []);
        if (data.settings) setSettings(data.settings);
        if (data.analytics) setAnalytics(data.analytics);
        if (data.learnedRules) setLearnedRules(data.learnedRules);
      }
      if (sr.ok) {
        setStatus(await sr.json());
      }
      if (tr.ok) {
        setTelemetry(await tr.json());
      }
      if (hr.ok) {
        const hj = await hr.json();
        setHealth(hj.integrations ?? []);
      }
    } catch {
      // keep previous state
    }
  }, [activeRunId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const updateStepState = (index: number, patch: Partial<PipelineStepProgress>) => {
    setPipelineSteps((prev) => prev.map((s) => (s.index === index ? { ...s, ...patch } : s)));
  };

  const openLeadWithTab = (lead: LeadRecord, tab: LeadDetailTab = "intel") => {
    setInspectedTab(tab);
    setInspectedLeadId(lead.id);
  };

  const handleRunAgent = async (params: AgentRunParams) => {
    setRunning(true);
    setPipelineSteps(INITIAL_PIPELINE_STEPS.map((s) => ({ ...s, status: "Pending", detail: undefined })));

    const postStep = async (payload: Record<string, unknown>) => {
      const r = await fetch("/api/agent/run", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Step failed (${r.status})`);
      return j;
    };

    try {
      updateStepState(1, { status: "Running", detail: "Searching Google Maps and public listings..." });
      const s1 = await postStep({ action: "discover", ...params });
      const runId = s1.runId as string;
      setActiveRunId(runId);
      setLeads(s1.leads ?? []);
      setRejectedLeads(s1.rejectedLeads ?? []);
      updateStepState(1, {
        status: s1.partialErrors?.length ? "Partially Completed" : "Completed",
        detail: `${s1.discoveredCount} businesses found (${s1.duplicatesRemoved ?? 0} duplicates skipped)`,
      });

      updateStepState(2, { status: "Running", detail: "Checking what kind of work each business does..." });
      const s2 = await postStep({ action: "score", runId });
      setLeads(s2.leads ?? []);
      if (s2.rejectedLeads) setRejectedLeads(s2.rejectedLeads);
      updateStepState(2, {
        status: s2.partialErrors?.length ? "Partially Completed" : "Completed",
        detail: `${s2.qualifiedCount ?? 0} of ${s2.scoredCount} look like a good match`,
      });

      updateStepState(3, { status: "Running", detail: "Finding the right person to contact..." });
      const s3 = await postStep({ action: "enrich", runId });
      setLeads(s3.leads ?? []);
      if (s3.rejectedLeads) setRejectedLeads(s3.rejectedLeads);
      updateStepState(3, {
        status: s3.partialErrors?.length ? "Partially Completed" : "Completed",
        detail: `Found ${s3.withVerifiedPrimary} primary contacts`,
      });

      updateStepState(4, { status: "Running", detail: "Preparing plain-language messages..." });
      const s4 = await postStep({ action: "draft", runId });
      setLeads(s4.leads ?? []);
      updateStepState(4, {
        status: s4.partialErrors?.length ? "Partially Completed" : "Completed",
        detail: `Prepared drafts for ${s4.draftedCount} businesses`,
      });

      updateStepState(5, { status: "Running", detail: "Getting your list ready..." });
      const s5 = await postStep({ action: "queue", runId });
      setLeads(s5.leads ?? []);
      updateStepState(5, { status: "Completed", detail: `${s5.queuedCount} businesses ready` });

      setToast({ msg: `Done — found ${s5.queuedCount} real businesses ready to review.` });
      await loadAll(runId);
    } catch (err) {
      const rawMsg = (err as Error).message;
      const friendlyMsg = rawMsg.includes("SERPER_API_KEY")
        ? "Google search key isn't configured yet. Switch to Sample Data above to explore pre-checked businesses."
        : rawMsg;
      setPipelineSteps((prev) =>
        prev.map((s) => (s.status === "Running" ? { ...s, status: "Failed", detail: friendlyMsg.slice(0, 90) } : s)),
      );
      setToast({ msg: friendlyMsg, err: true });
      await loadAll();
    } finally {
      setRunning(false);
    }
  };

  const handleRetryStage = async (stageKey: "score" | "enrich" | "draft" | "queue", explicitRunId?: string) => {
    const targetRunId = explicitRunId || activeRunId || runs[0]?.id;
    if (!targetRunId) {
      setToast({ msg: "No run selected to retry.", err: true });
      return;
    }
    const idxMap: Record<typeof stageKey, number> = { score: 2, enrich: 3, draft: 4, queue: 5 };
    setRunning(true);
    updateStepState(idxMap[stageKey], { status: "Running", detail: "Retrying stage..." });
    try {
      const r = await fetch("/api/agent/run", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: stageKey, runId: targetRunId, isRetry: true }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Retry failed (${r.status})`);
      if (j.leads) setLeads(j.leads);
      if (j.rejectedLeads) setRejectedLeads(j.rejectedLeads);
      updateStepState(idxMap[stageKey], {
        status: j.partialErrors?.length ? "Partially Completed" : "Completed",
        detail: `Retry completed`,
      });
      setToast({ msg: `Retried "${stageKey}" stage on run ${targetRunId.slice(0, 8)}… cleanly.` });
      await loadAll(targetRunId);
    } catch (err) {
      updateStepState(idxMap[stageKey], { status: "Failed", detail: (err as Error).message.slice(0, 90) });
      setToast({ msg: (err as Error).message, err: true });
    } finally {
      setRunning(false);
    }
  };

  const handleTestIntegration = async (provider: IntegrationHealthItem["provider"]) => {
    const r = await fetch("/api/health", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ provider }),
    });
    const j = await r.json().catch(() => ({}));
    if (j.integrations) setHealth(j.integrations);
    setToast({
      msg: j.ok ? `${provider} connectivity verified.` : `${provider} check failed: ${j.error || "Not configured"}`,
      err: !j.ok,
    });
    await loadAll();
  };

  const handleToggleRule = async (ruleId: string, nextActive: boolean) => {
    setBusyRuleId(ruleId);
    try {
      const r = await fetch("/api/learned-rules", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: ruleId, active: nextActive }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setToast({ msg: j.error || "Could not update learned rule", err: true });
        return;
      }
      if (j.rules) setLearnedRules(j.rules);
      setToast({ msg: nextActive ? "Learned rule turned on." : "Learned rule paused." });
    } finally {
      setBusyRuleId(null);
    }
  };

  const patchLead = async (leadId: string, body: Record<string, unknown>, successMsg?: string) => {
    setBusyAction("patch");
    try {
      const r = await fetch(`/api/leads/${leadId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setToast({ msg: j.error || "Update failed", err: true });
        return;
      }
      setLeads((prev) => prev.map((l) => (l.id === leadId ? j.lead : l)));
      if (successMsg) setToast({ msg: successMsg });
      await loadAll();
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendEmail = async (leadId: string, subject: string, body: string) => {
    setBusyAction("email");
    try {
      const r = await fetch("/api/outreach/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ leadId, step: 0, customSubject: subject, customBody: body }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setToast({ msg: j.error || "Email dispatch failed", err: true });
        return;
      }
      setLeads((prev) => prev.map((l) => (l.id === leadId ? j.lead : l)));
      setToast({
        msg: j.safeDemo
          ? `Safe Demo Mode (${j.mode}): Email routed to ${j.actualTo} — Intended for ${j.intendedFor}.`
          : `Email sent (${j.mode}) to ${j.actualTo}.`,
      });
      await loadAll();
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendLinkedinDm = async (leadId: string, message: string) => {
    setBusyAction("linkedin");
    try {
      const r = await fetch("/api/outreach/linkedin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ leadId, message }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setToast({ msg: j.error || "LinkedIn DM dispatch failed", err: true });
        return;
      }
      setLeads((prev) => prev.map((l) => (l.id === leadId ? j.lead : l)));
      setToast({ msg: j.note || "LinkedIn DM logged." });
      await loadAll();
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendFollowUp = async (leadId: string, fStep: 1 | 2) => {
    setBusyAction(fStep === 1 ? "f1" : "f2");
    try {
      const r = await fetch("/api/outreach/followups", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ leadId, forceStep: fStep }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setToast({ msg: j.error || "Follow-up dispatch failed", err: true });
        return;
      }
      if (j.lead) setLeads((prev) => prev.map((l) => (l.id === leadId ? j.lead : l)));
      setToast({ msg: `Follow-up #${fStep} dispatched via Safe Mode.` });
      await loadAll();
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunDueFollowUps = async () => {
    setBusyAction("followups");
    try {
      const r = await fetch("/api/outreach/followups", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setToast({ msg: j.error || "Follow-up runner failed", err: true });
        return;
      }
      setToast({ msg: `Follow-up runner complete: ${j.processed} sent, ${j.skipped} skipped.` });
      await loadAll();
    } finally {
      setBusyAction(null);
    }
  };

  const handleSimulateReply = async (leadId: string, replyOption: string) => {
    setBusyAction("simreply");
    try {
      const r = await fetch("/api/outreach/simulate-reply", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ leadId, replyOption }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setToast({ msg: j.error || "Simulate reply failed", err: true });
        return;
      }
      if (j.lead) setLeads((prev) => prev.map((l) => (l.id === leadId ? j.lead : l)));
      if (j.result) setSimulatedReplies((prev) => ({ ...prev, [leadId]: j.result }));
      setSelectedId(leadId);
      setToast({ msg: `${j.result?.intentLabel} — ${j.result?.cadenceStatusLabel}.` });
      await loadAll();
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveSettings = async (next: Partial<AppSettingsRecord>) => {
    const r = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(next),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      setToast({ msg: j.error || "Failed to save settings", err: true });
      return;
    }
    setSettings(j.settings);
    setToast({ msg: "Platform settings saved." });
  };

  const inspectedLead = useMemo(() => leads.find((l) => l.id === inspectedLeadId) ?? null, [leads, inspectedLeadId]);
  const checkedCount = leads.filter((l) => l.checkedByYou).length;
  const sentCount = leads.filter((l) => !!l.emailSentAt || !!l.linkedinDmSentAt).length;
  const verificationAlertCount = leads.filter(
    (l) => l.confidenceLevel === "Low" || (l.privacyFlags.length > 0 && !l.humanConfirmedBusiness),
  ).length;
  const followUpCount = leads.filter((l) => l.cadenceStatus === "active").length;
  const totalDupes = activeRunId
    ? runs.find((r) => r.id === activeRunId)?.duplicatesRemoved ?? 0
    : runs.reduce((a, r) => a + r.duplicatesRemoved, 0);

  return (
    <DemoContext.Provider value={{ demo: false }}>
      <Frame
        mode="live"
        onMode={onMode}
        onLanding={onLanding}
        status={status}
        me={me}
        onSignOut={onSignOut}
        step={step}
        onStep={setStep}
        leadCount={leads.length}
        verificationAlertCount={verificationAlertCount}
        followUpCount={followUpCount}
        checkedCount={checkedCount}
        sentCount={sentCount}
        toast={toast}
        onDismissToast={() => setToast(null)}
      >
        {step === "overview" && (
          <OverviewStep
            demo={false}
            leads={leads}
            runs={runs}
            analytics={analytics}
            onGoStep={setStep}
            onSelectLead={openLeadWithTab}
            onOpenOutreach={(lead) => {
              setSelectedId(lead.id);
              setStep("outreach");
            }}
            onMarkContacted={(lead) =>
              patchLead(lead.id, { pipelineStage: "contacted", editReason: "Marked contacted from Monday Action List" }, `Marked ${lead.companyName} as contacted.`)
            }
            onTogglePriorityList={(lead, next) =>
              patchLead(lead.id, { inPriorityList: next, editReason: "Priority list toggle from Monday Action List" }, next ? `Added ${lead.companyName} to Priority List.` : `Removed ${lead.companyName} from Priority List.`)
            }
          />
        )}

        {step === "runner" && (
          <DiscoveryRunnerStep
            demo={false}
            settings={settings}
            leads={leads}
            runs={runs}
            running={running}
            steps={pipelineSteps}
            onRunAgent={handleRunAgent}
            onRetryStage={handleRetryStage}
            onOpenPipeline={() => setStep("leads")}
            onOpenOutreach={() => setStep("outreach")}
            onSwitchToDemo={() => onMode("demo")}
            onExportCsv={() => {
              window.location.href = activeRunId ? `/api/export?runId=${encodeURIComponent(activeRunId)}` : "/api/export";
            }}
          />
        )}

        {step === "leads" && (
          <RankedPipelineStep
            leads={leads}
            rejectedLeads={rejectedLeads}
            settings={settings}
            onToggleChecked={(lead, next) => patchLead(lead.id, { checkedByYou: next, editReason: "Audit toggle in Lead Intelligence" })}
            onSaveEditedByHand={(lead, note) => patchLead(lead.id, { editedByHand: note, editReason: "Manual table audit note" }, `Updated audit note for ${lead.companyName}.`)}
            onExportCsv={() => {
              window.location.href = `/api/export?format=csv${activeRunId ? `&runId=${encodeURIComponent(activeRunId)}` : ""}`;
            }}
            onExportSheets={() => {
              window.location.href = `/api/export?format=sheets${activeRunId ? `&runId=${encodeURIComponent(activeRunId)}` : ""}`;
            }}
            onInspectLead={(l) => openLeadWithTab(l, "intel")}
            onOpenOutreach={(lead) => {
              setSelectedId(lead.id);
              setStep("outreach");
            }}
            onOpenSettings={() => setStep("settings")}
            onGoRunner={() => setStep("runner")}
          />
        )}

        {step === "outreach" && (
          <OutreachCadenceStep
            demo={false}
            leads={leads}
            settings={settings}
            selectedId={selectedId}
            onSelect={setSelectedId}
            status={status}
            busyAction={busyAction}
            simulatedReplies={simulatedReplies}
            onSaveDraft={(id, subject, body) =>
              patchLead(id, { outreachSubject: subject, openingOutreach: body, editReason: "Edited message text" }, "Saved changes to message.")
            }
            onSendEmail={handleSendEmail}
            onSendLinkedinDm={handleSendLinkedinDm}
            onSendFollowUp={handleSendFollowUp}
            onRunDueFollowUps={handleRunDueFollowUps}
            onMarkContacted={(lead) =>
              patchLead(lead.id, { pipelineStage: "contacted", editReason: "Marked contacted manually" }, `Marked ${lead.companyName} as contacted.`)
            }
            onMarkReplied={(id) => patchLead(id, { cadenceStatus: "replied", editReason: "Marked replied manually" }, "Marked as replied — follow-ups stopped.")}
            onSimulateReply={handleSimulateReply}
            onInspectLead={(l) => openLeadWithTab(l, "intel")}
            onNotify={(msg, err) => setToast({ msg, err })}
            onGoPipeline={() => setStep("leads")}
          />
        )}

        {step === "followups" && (
          <FollowUpManagerStep
            leads={leads}
            settings={settings}
            busyAction={busyAction}
            simulatedReplies={simulatedReplies}
            onSendFollowUp={handleSendFollowUp}
            onRunDueFollowUps={handleRunDueFollowUps}
            onSimulateReply={handleSimulateReply}
            onStopCadence={(id) => patchLead(id, { cadenceStatus: "stopped", editReason: "Manually stopped follow-up cadence" }, "Follow-up sequence stopped.")}
            onOpenOutreach={(l) => {
              setSelectedId(l.id);
              setStep("outreach");
            }}
          />
        )}

        {step === "verification" && (
          <VerificationCentreStep
            leads={leads}
            learnedRules={learnedRules}
            busyAction={busyAction}
            busyRuleId={busyRuleId}
            onApplyCorrection={(id, patch) => patchLead(id, patch, "Saved confirmed details & updated learned rules.")}
            onToggleRule={handleToggleRule}
            onInspectLead={(l) => openLeadWithTab(l, "intel")}
          />
        )}

        {step === "analytics" && (
          <AnalyticsStep
            demo={false}
            leads={leads}
            runs={runs}
            learnedRules={learnedRules}
            busyRuleId={busyRuleId}
            duplicatesRemoved={totalDupes}
            rejectedCount={rejectedLeads.length}
            telemetry={telemetry}
            onToggleRule={handleToggleRule}
            onSwitchToHealthcareDemo={() => onMode("demo")}
          />
        )}

        {step === "history" && (
          <RunHistoryStep
            demo={false}
            runs={runs}
            onReopenRun={async (runId) => {
              setActiveRunId(runId);
              await loadAll(runId);
              setStep("leads");
              setToast({ msg: `Reopened discovery run ${runId.slice(0, 8)}…` });
            }}
            onRetryRunStage={(runId, stageKey) => handleRetryStage(stageKey, runId)}
            onExportRunCsv={(runId) => {
              window.location.href = `/api/export?runId=${encodeURIComponent(runId)}`;
            }}
            onGoRunner={() => setStep("runner")}
          />
        )}

        {step === "settings" && (
          <SettingsStep
            demo={false}
            settings={settings}
            health={health}
            onTestIntegration={handleTestIntegration}
            onSaveSettings={handleSaveSettings}
          />
        )}

        {inspectedLead && (
          <LeadDetailPanel
            lead={inspectedLead}
            settings={settings}
            initialTab={inspectedTab}
            onClose={() => setInspectedLeadId(null)}
            onOpenOutreach={(l) => {
              setSelectedId(l.id);
              setStep("outreach");
            }}
            onSaveHumanNotes={(id, notes) => patchLead(id, { humanNotes: notes, editReason: "Updated verification notes" }, "Saved human notes.")}
            onConfirmBusiness={(id) => patchLead(id, { confirmBusiness: true, editReason: "Confirmed business in detail drawer" }, "Business confirmed.")}
            onConfirmContact={(id) => patchLead(id, { confirmContact: true, editReason: "Confirmed contact in detail drawer" }, "Contact confirmed.")}
            onRejectBusiness={(id) => patchLead(id, { rejectBusiness: true, editReason: "Disqualified in detail drawer" }, "Lead disqualified and cadence stopped.")}
            onTogglePriorityList={(lead, next) =>
              patchLead(lead.id, { inPriorityList: next, editReason: "Priority list toggle in detail drawer" }, next ? "Added to Priority List." : "Removed from Priority List.")
            }
          />
        )}
      </Frame>
    </DemoContext.Provider>
  );
}
