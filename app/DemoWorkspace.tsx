"use client";

import { useEffect, useMemo, useState } from "react";
import { DEFAULT_APP_SETTINGS, DEFAULT_DEMO_RECIPIENT_EMAIL } from "@/config/human-archive";
import { buildDemoHealthcare5Leads, buildDemoHealthcareRejectedLeads } from "@/lib/demo-healthcare-5";
import { buildDemoRejectedLeads, buildDemoRepair50Leads } from "@/lib/demo-repair-50";
import { buildExact15ColumnCsv } from "@/lib/ha-csv";
import { computeDeploymentEconomics } from "@/lib/ha-economics";
import { derivePipelineStage } from "@/lib/ha-intelligence";
import { buildDemoSeedLearnedRules, extractLearnedRulesFromFeedback } from "@/lib/ha-learning-pure";
import { classifyAndDraftSimulatedReply } from "@/lib/ha-scripts";
import type {
  AnalyticsSummary,
  AppSettingsRecord,
  AuditTrailEntry,
  DiscoveryRunRecord,
  DispatchLog,
  IntegrationHealthItem,
  LearnedRuleRecord,
  LeadRecord,
  PipelineStage,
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
import type { ApiStatus, DemoDatasetKey, Mode } from "./TopBar";
import VerificationCentreStep from "./VerificationCentreStep";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const DEMO_STATUS: ApiStatus = {
  serper: "live",
  gemini: "live",
  nativeEmail: "active",
  emailDiscoveryMode: "native+zerobounce_verified",
  zerobounce: "live",
  resend: "live",
  linkedin: "playwright",
  safeDemoMode: true,
  demoRecipientEmail: DEFAULT_DEMO_RECIPIENT_EMAIL,
  demoLinkedinUrl: "https://www.linkedin.com/in/demo-safe-recipient",
  demoWhatsappNumber: "",
  daily: { emailsToday: 0, emailCap: 25, dmsToday: 0, dmCap: 15 },
};

export default function DemoWorkspace({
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
  const repair50 = useMemo(() => buildDemoRepair50Leads(), []);
  const repairRej = useMemo(() => buildDemoRejectedLeads(), []);
  const health5 = useMemo(() => buildDemoHealthcare5Leads(), []);
  const healthRej = useMemo(() => buildDemoHealthcareRejectedLeads(), []);

  const [demoDataset, setDemoDataset] = useState<DemoDatasetKey>("repair_50");
  const [leads, setLeads] = useState<LeadRecord[]>(repair50);
  const [rejectedLeads, setRejectedLeads] = useState<RejectedLeadRecord[]>(repairRej);
  const [settings, setSettings] = useState<AppSettingsRecord>({ ...DEFAULT_APP_SETTINGS });
  const [selectedId, setSelectedId] = useState<string | null>(repair50[0]?.id ?? null);
  const [inspectedLeadId, setInspectedLeadId] = useState<string | null>(null);
  const [inspectedTab, setInspectedTab] = useState<LeadDetailTab>("intel");
  const [health, setHealth] = useState<IntegrationHealthItem[]>([]);
  const [learnedRules, setLearnedRules] = useState<LearnedRuleRecord[]>(() => buildDemoSeedLearnedRules());
  const [simulatedReplies, setSimulatedReplies] = useState<Record<string, SimulatedReplyResult>>({});
  const [running, setRunning] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [pipelineSteps, setPipelineSteps] = useState<PipelineStepProgress[]>(
    INITIAL_PIPELINE_STEPS.map((s) => ({
      ...s,
      status: "Completed",
      detail: "Pre-verified sandbox ready",
    })),
  );
  const [daily, setDaily] = useState({ emailsToday: 0, emailCap: 25, dmsToday: 0, dmCap: 15 });
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);

  useEffect(() => {
    fetch("/api/health", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.integrations) setHealth(j.integrations);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(t);
  }, [toast]);

  const handleSwitchDataset = (key: DemoDatasetKey) => {
    setDemoDataset(key);
    const nextLeads = key === "healthcare_5" ? health5 : repair50;
    const nextRej = key === "healthcare_5" ? healthRej : repairRej;
    setLeads(nextLeads);
    setRejectedLeads(nextRej);
    setSelectedId(nextLeads[0]?.id ?? null);
    setInspectedLeadId(null);
    setToast({
      msg:
        key === "healthcare_5"
          ? "Switched Demo Sandbox to Healthcare & Pharmacy (5 Leads · Delhi NCR with privacy guardrails)."
          : "Switched Demo Sandbox to Repair & Servicing (50 Leads · Delhi NCR & Hyderabad).",
    });
  };

  const demoRuns: DiscoveryRunRecord[] = useMemo(
    () => [
      {
        id: "demo-run-repair-50",
        industry: "Repair and Servicing",
        subIndustry: null,
        cities: "Delhi NCR, Hyderabad",
        targetCount: 50,
        minWorkers: 3,
        businessSizePref: "any",
        readinessPref: "any",
        status: "completed",
        currentStep: 5,
        stepSummary: ["50 verified repair workshops ranked 1–50"],
        discoveredCount: 50,
        duplicatesRemoved: 14,
        qualifiedCount: 42,
        rejectedCount: repairRej.length,
        verifiedCount: 28,
        scoredCount: 50,
        enrichedCount: 50,
        draftedCount: 50,
        queuedCount: 50,
        apiUsage: { serperQueries: 12, geminiScoringCalls: 50 },
        stageStatuses: {
          discover: { status: "Completed", updatedAt: "2026-12-01T09:01:00.000Z", attempts: 1, detail: "50 unique workshops" },
          score: { status: "Completed", updatedAt: "2026-12-01T09:02:00.000Z", attempts: 1, detail: "50 dual-scored" },
          enrich: { status: "Completed", updatedAt: "2026-12-01T09:03:00.000Z", attempts: 1, detail: "43 primary contacts" },
          draft: { status: "Completed", updatedAt: "2026-12-01T09:04:00.000Z", attempts: 1, detail: "50 kits drafted" },
          queue: { status: "Completed", updatedAt: "2026-12-01T09:05:00.000Z", attempts: 1, detail: "50 queued safely" },
        },
        retryLog: [],
        estimatedApiCostUsd: 0.042,
        error: null,
        completedAt: "2026-12-01T09:05:00.000Z",
        createdAt: "2026-12-01T09:00:00.000Z",
      },
      {
        id: "demo-run-healthcare-5",
        industry: "Healthcare and Pharmacy",
        subIndustry: "Dental & Optical Labs",
        cities: "Delhi NCR",
        targetCount: 5,
        minWorkers: 5,
        businessSizePref: "any",
        readinessPref: "any",
        status: "completed",
        currentStep: 5,
        stepSummary: ["5 non-patient healthcare lab benches verified with privacy flags"],
        discoveredCount: 5,
        duplicatesRemoved: 2,
        qualifiedCount: 5,
        rejectedCount: healthRej.length,
        verifiedCount: 4,
        scoredCount: 5,
        enrichedCount: 5,
        draftedCount: 5,
        queuedCount: 5,
        apiUsage: { serperQueries: 3, geminiScoringCalls: 5 },
        stageStatuses: {
          discover: { status: "Completed", updatedAt: "2026-12-02T09:00:30.000Z", attempts: 1, detail: "5 labs loaded" },
          score: { status: "Completed", updatedAt: "2026-12-02T09:01:00.000Z", attempts: 1, detail: "5 dual-scored" },
          enrich: { status: "Completed", updatedAt: "2026-12-02T09:01:30.000Z", attempts: 1, detail: "4 primary contacts" },
          draft: { status: "Completed", updatedAt: "2026-12-02T09:01:45.000Z", attempts: 1, detail: "5 kits drafted" },
          queue: { status: "Completed", updatedAt: "2026-12-02T09:02:00.000Z", attempts: 1, detail: "5 queued safely" },
        },
        retryLog: [],
        estimatedApiCostUsd: 0.008,
        error: null,
        completedAt: "2026-12-02T09:02:00.000Z",
        createdAt: "2026-12-02T09:00:00.000Z",
      },
    ],
    [repairRej.length, healthRej.length],
  );

  const updateLead = (id: string, fn: (lead: LeadRecord) => LeadRecord) => {
    setLeads((prev) => prev.map((l) => (l.id === id ? fn(l) : l)));
  };

  const handleRunDemoAgent = async (params: AgentRunParams) => {
    setRunning(true);
    setPipelineSteps(INITIAL_PIPELINE_STEPS.map((s) => ({ ...s, status: "Pending", detail: undefined })));

    const isHealthcare = params.industry.toLowerCase().includes("health");
    const sourcePool = isHealthcare ? health5 : repair50;
    const sourceRej = isHealthcare ? healthRej : repairRej;
    setDemoDataset(isHealthcare ? "healthcare_5" : "repair_50");

    const matching = sourcePool.filter((l) =>
      params.cities.some((c) => l.city.toLowerCase().includes(c.toLowerCase()) || c.toLowerCase().includes(l.city.toLowerCase())),
    );
    const subset = (matching.length > 0 ? matching : sourcePool)
      .slice(0, params.targetCount)
      .map((l, idx) => ({ ...l, rank: idx + 1 }));

    const stepsInfo: [number, string][] = [
      [1, `Loaded ${subset.length} real sample businesses (${params.cities.join(", ")})`],
      [2, `Checked work type & team size for ${subset.length} businesses`],
      [3, `Found ${subset.filter((l) => !!l.primaryName).length} people to contact`],
      [4, `Prepared suggested messages for ${subset.length} businesses`],
      [5, `${subset.length} businesses ready to review`],
    ];

    for (const [idx, doneText] of stepsInfo) {
      setPipelineSteps((prev) => prev.map((s) => (s.index === idx ? { ...s, status: "Running", detail: "Working..." } : s)));
      await sleep(260);
      setPipelineSteps((prev) => prev.map((s) => (s.index === idx ? { ...s, status: "Completed", detail: doneText } : s)));
    }

    setLeads(subset);
    setRejectedLeads(sourceRej);
    setSelectedId(subset[0]?.id ?? null);
    setRunning(false);
    setToast({
      msg: `Done — loaded ${subset.length} sample ${params.industry} businesses.`,
    });
  };

  const applyLocalCorrection = async (
    leadId: string,
    patch: Record<string, unknown>,
    successMsg?: string,
  ) => {
    const reason = String(patch.editReason || "Manual HITL audit in Demo Sandbox");
    updateLead(leadId, (l) => {
      const logs: AuditTrailEntry[] = [...l.auditLogs];
      const editedFields: string[] = [];
      const addLog = (field: string, prev: string, next: string) => {
        if (prev !== next) {
          logs.unshift({
            id: `demo-audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            field,
            previousValue: prev,
            updatedValue: next,
            reason,
            createdAt: new Date().toISOString(),
          });
          editedFields.push(field);
        }
      };

      const next: LeadRecord = { ...l };
      if (typeof patch.checkedByYou === "boolean") {
        addLog("checkedByYou", l.checkedByYou ? "Yes" : "No", patch.checkedByYou ? "Yes" : "No");
        next.checkedByYou = patch.checkedByYou;
      }
      if (typeof patch.confirmBusiness === "boolean") {
        addLog("humanConfirmedBusiness", String(l.humanConfirmedBusiness), String(patch.confirmBusiness));
        next.humanConfirmedBusiness = patch.confirmBusiness;
        if (patch.confirmBusiness) {
          next.humanDisqualified = false;
          next.checkedByYou = true;
        }
      }
      if (typeof patch.rejectBusiness === "boolean") {
        addLog("humanDisqualified", String(l.humanDisqualified), String(patch.rejectBusiness));
        next.humanDisqualified = patch.rejectBusiness;
        if (patch.rejectBusiness) {
          next.readinessClass = "DISQUALIFIED";
          next.pipelineStage = "disqualified";
          next.cadenceStatus = "stopped";
          next.nextFollowUpAt = null;
          next.checkedByYou = true;
        }
      }
      if (typeof patch.confirmContact === "boolean") {
        addLog("humanConfirmedContact", String(l.humanConfirmedContact), String(patch.confirmContact));
        next.humanConfirmedContact = patch.confirmContact;
        if (patch.confirmContact) {
          next.primaryVerifyStatus = "Verified";
          next.checkedByYou = true;
        }
      }
      if (typeof patch.inPriorityList === "boolean") {
        addLog("inPriorityList", l.inPriorityList ? "Yes" : "No", patch.inPriorityList ? "Yes" : "No");
        next.inPriorityList = patch.inPriorityList;
      }
      if (patch.pipelineStage === "contacted" && !next.emailSentAt) {
        addLog("pipelineStage", l.pipelineStage, "contacted");
        next.emailSentAt = new Date().toISOString();
        next.emailSendMode = "manual_demo_contacted";
      }
      if (typeof patch.personToContact === "string") {
        addLog("personToContact", l.personToContact, patch.personToContact);
        next.personToContact = patch.personToContact;
      }
      if (typeof patch.approxWorkers === "string") {
        addLog("approxWorkers", l.approxWorkers, patch.approxWorkers);
        next.approxWorkers = patch.approxWorkers;
        const econ = computeDeploymentEconomics(patch.approxWorkers, settings);
        next.estimatedRecordingHours = econ.estimatedRecordingHours;
        next.estimatedSitePayoutINR = econ.illustrativeSitePayoutINR;
      }
      if (typeof patch.handsOnWork === "string") {
        addLog("handsOnWork", l.handsOnWork, patch.handsOnWork);
        next.handsOnWork = patch.handsOnWork;
      }
      if (typeof patch.outreachSubject === "string") {
        addLog("outreachSubject", l.outreachSubject ?? "", patch.outreachSubject);
        next.outreachSubject = patch.outreachSubject;
      }
      if (typeof patch.openingOutreach === "string") {
        addLog("openingOutreach", l.openingOutreach, patch.openingOutreach);
        next.openingOutreach = patch.openingOutreach;
      }
      if (typeof patch.priority === "string") {
        addLog("priority", l.priority, patch.priority);
        next.priority = patch.priority as LeadRecord["priority"];
      }
      if (typeof patch.readinessClass === "string") {
        addLog("readinessClass", l.readinessClass, patch.readinessClass);
        next.readinessClass = patch.readinessClass as LeadRecord["readinessClass"];
      }
      if (typeof patch.humanNotes === "string") {
        addLog("humanNotes", l.humanNotes ?? "", patch.humanNotes);
        next.humanNotes = patch.humanNotes;
      }
      if (typeof patch.cadenceStatus === "string") {
        addLog("cadenceStatus", l.cadenceStatus, patch.cadenceStatus);
        next.cadenceStatus = patch.cadenceStatus as LeadRecord["cadenceStatus"];
        if (patch.cadenceStatus === "replied") {
          next.repliedAt = new Date().toISOString();
          next.nextFollowUpAt = null;
        } else if (patch.cadenceStatus === "stopped") {
          next.nextFollowUpAt = null;
        }
      }
      if (typeof patch.editedByHand === "string") {
        next.editedByHand = patch.editedByHand;
      } else if (editedFields.length > 0) {
        const prev = l.editedByHand !== "No" ? `${l.editedByHand}; ` : "";
        next.editedByHand = `${prev}Yes (edited ${editedFields.join(", ")})`.slice(0, 240);
      }
      next.pipelineStage = derivePipelineStage(next);
      next.auditLogs = logs;
      return next;
    });
    const existingTarget = leads.find((item) => item.id === leadId);
    if (existingTarget) {
      const drafts = extractLearnedRulesFromFeedback(existingTarget, patch as never);
      if (drafts.length > 0) {
        const nowIso = new Date().toISOString();
        setLearnedRules((prevRules) => {
          const nextRules = [...prevRules];
          for (const d of drafts) {
            const idx = nextRules.findIndex((r) => r.ruleKey === d.ruleKey);
            if (idx >= 0) {
              nextRules[idx] = {
                ...nextRules[idx],
                occurrences: nextRules[idx].occurrences + 1,
                title: d.title,
                instruction: d.instruction,
                sourceCompany: d.sourceCompany,
                sourceReason: d.sourceReason,
                updatedAt: nowIso,
              };
            } else {
              nextRules.unshift({
                id: `demo-rule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                ruleKey: d.ruleKey,
                category: d.category,
                industry: d.industry,
                pattern: d.pattern,
                title: d.title,
                instruction: d.instruction,
                sourceCompany: d.sourceCompany,
                sourceReason: d.sourceReason,
                occurrences: 1,
                active: true,
                createdAt: nowIso,
                updatedAt: nowIso,
              });
            }
          }
          return nextRules;
        });
      }
    }
    if (successMsg) setToast({ msg: successMsg });
  };

  const handleToggleRule = async (ruleId: string, nextActive: boolean) => {
    setLearnedRules((prev) => prev.map((r) => (r.id === ruleId ? { ...r, active: nextActive } : r)));
    setToast({ msg: nextActive ? "Learned rule turned on." : "Learned rule paused." });
  };

  const handleSendEmail = async (leadId: string, subject: string, _body: string) => {
    setBusyAction("email");
    await sleep(300);
    const now = new Date();
    const lead = leads.find((l) => l.id === leadId);
    if (lead) {
      const actualSubject = `[DEMO — Intended for: ${lead.primaryName || lead.companyName} <${lead.primaryEmail || "no-email@workshop.local"}>] ${subject}`;
      const log: DispatchLog = {
        at: now.toISOString(),
        channel: "email",
        mode: "resend_safe_demo_sandbox",
        target: DEMO_STATUS.demoRecipientEmail,
        intendedFor: `${lead.primaryName || lead.companyName} <${lead.primaryEmail || "none"}>`,
        subject: actualSubject,
        note: `Demo Sandbox: simulated Safe-Mode email to ${DEMO_STATUS.demoRecipientEmail}.`,
        status: "sent",
      };
      updateLead(leadId, (l) => ({
        ...l,
        emailSentAt: now.toISOString(),
        emailSendMode: "resend_safe_demo_sandbox",
        emailRecipientActual: DEMO_STATUS.demoRecipientEmail,
        cadenceStep: Math.max(l.cadenceStep, 1),
        cadenceStatus: "active",
        pipelineStage: l.pipelineStage === "replied" || l.pipelineStage === "interested" ? l.pipelineStage : "contacted",
        nextFollowUpAt: new Date(now.getTime() + settings.followUpDay1 * 86400000).toISOString(),
        outreachLogs: [log, ...l.outreachLogs],
      }));
      setDaily((d) => ({ ...d, emailsToday: d.emailsToday + 1 }));
      setToast({ msg: `Safe Demo Sandbox: Logged email routed to ${DEMO_STATUS.demoRecipientEmail}.` });
    }
    setBusyAction(null);
  };

  const handleSendLinkedinDm = async (leadId: string, _message: string) => {
    setBusyAction("linkedin");
    await sleep(300);
    const now = new Date();
    const lead = leads.find((l) => l.id === leadId);
    if (lead) {
      const log: DispatchLog = {
        at: now.toISOString(),
        channel: "linkedin",
        mode: "playwright_safe_demo_sandbox",
        target: DEMO_STATUS.demoLinkedinUrl,
        intendedFor: `${lead.primaryName || lead.companyName} (${lead.primaryLinkedin || "no LinkedIn URL"})`,
        note: `Demo Sandbox: logged Playwright DM targeting DEMO_LINKEDIN_URL.`,
        status: "sent",
      };
      updateLead(leadId, (l) => ({
        ...l,
        linkedinDmSentAt: now.toISOString(),
        linkedinDmMode: "playwright_safe_demo_sandbox",
        linkedinDmTarget: DEMO_STATUS.demoLinkedinUrl,
        cadenceStep: Math.max(l.cadenceStep, 1),
        cadenceStatus: l.cadenceStatus === "ready" ? "active" : l.cadenceStatus,
        pipelineStage: l.pipelineStage === "replied" || l.pipelineStage === "interested" ? l.pipelineStage : "contacted",
        nextFollowUpAt: l.nextFollowUpAt ?? new Date(now.getTime() + settings.followUpDay1 * 86400000).toISOString(),
        outreachLogs: [log, ...l.outreachLogs],
      }));
      setDaily((d) => ({ ...d, dmsToday: d.dmsToday + 1 }));
      setToast({ msg: `Safe Demo Sandbox: Logged LinkedIn DM targeting DEMO_LINKEDIN_URL.` });
    }
    setBusyAction(null);
  };

  const handleSendFollowUp = async (leadId: string, fStep: 1 | 2) => {
    setBusyAction(fStep === 1 ? "f1" : "f2");
    await sleep(250);
    const now = new Date();
    const log: DispatchLog = {
      at: now.toISOString(),
      channel: fStep === 1 ? "followup_1" : "followup_2",
      mode: "resend_safe_demo_sandbox",
      target: DEMO_STATUS.demoRecipientEmail,
      note: fStep === 1 ? "Day 3 follow-up logged in Demo Sandbox." : "Day 6 final follow-up logged. Cadence auto-stopped.",
      status: "sent",
    };
    updateLead(leadId, (l) => ({
      ...l,
      cadenceStep: fStep === 1 ? Math.max(l.cadenceStep, 2) : 3,
      cadenceStatus: fStep === 2 ? "completed" : "active",
      followUp1SentAt: fStep === 1 ? now.toISOString() : l.followUp1SentAt,
      followUp2SentAt: fStep === 2 ? now.toISOString() : l.followUp2SentAt,
      nextFollowUpAt: fStep === 1 ? new Date(now.getTime() + 3 * 86400000).toISOString() : null,
      outreachLogs: [log, ...l.outreachLogs],
    }));
    setDaily((d) => ({ ...d, emailsToday: d.emailsToday + 1 }));
    setToast({ msg: `Demo Sandbox: Follow-up #${fStep} logged.` });
    setBusyAction(null);
  };

  const handleSimulateReply = async (leadId: string, replyOption: string) => {
    const target = leads.find((l) => l.id === leadId);
    if (!target) return;
    const result = classifyAndDraftSimulatedReply(
      {
        companyName: target.companyName,
        city: target.city,
        primaryName: target.primaryName,
        handsOnWork: target.handsOnWork,
        estimatedRecordingHours: target.estimatedRecordingHours,
        estimatedSitePayoutINR: target.estimatedSitePayoutINR,
      },
      replyOption,
    );
    const log: DispatchLog = {
      at: result.at,
      channel: "system",
      mode: result.shouldStopCadence ? "simulated_reply_auto_stop" : "simulated_no_response",
      target: target.companyName,
      note: result.shouldStopCadence
        ? `Demo Sandbox reply "${result.replyOption}" -> ${result.intentLabel}. Cadence ${result.cadenceStatusLabel}.`
        : `Demo Sandbox "${result.replyOption}" -> Cadence stays active.`,
      status: "logged",
    };
    updateLead(leadId, (l) => ({
      ...l,
      cadenceStatus: result.shouldStopCadence ? "replied" : l.cadenceStatus === "ready" ? "active" : l.cadenceStatus,
      repliedAt: result.shouldStopCadence ? result.at : l.repliedAt,
      nextFollowUpAt: result.shouldStopCadence ? null : l.nextFollowUpAt ?? new Date(Date.now() + 3 * 86400000).toISOString(),
      replyIntent: result.intent,
      replyOption: result.replyOption,
      replyDraftSuggested: result.suggestedReply,
      pipelineStage: result.nextPipelineStage,
      outreachLogs: [log, ...l.outreachLogs],
    }));
    setSimulatedReplies((prev) => ({ ...prev, [leadId]: result }));
    setSelectedId(leadId);
    setToast({ msg: `Demo Sandbox: ${result.intentLabel} — ${result.cadenceStatusLabel}.` });
  };

  const handleExportCsv = (format: "csv" | "sheets") => {
    const csv = buildExact15ColumnCsv(leads);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download =
      format === "sheets"
        ? `human-archive-${demoDataset}-google-sheets.csv`
        : `human-archive-${demoDataset}-15-cols.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setToast({
      msg:
        leads.length < 50
          ? `Exported ${leads.length} leads (shortfall disclosed: ${leads.length}/50 verified leads).`
          : `Exported exact 15-column ${format === "sheets" ? "Google Sheets" : "CSV"} file (50 leads).`,
    });
  };

  const demoAnalytics: AnalyticsSummary = useMemo(() => {
    const stageCounts: Record<PipelineStage, number> = {
      discovered: 0,
      qualified: 0,
      verified: 0,
      outreach_ready: 0,
      contacted: 0,
      replied: 0,
      interested: 0,
      meeting: 0,
      deployment_opportunity: 0,
      disqualified: 0,
    };
    let qualified = 0;
    let verifiedBusinesses = 0;
    let verifiedDecisionMakers = 0;
    let verifiedEmails = 0;
    let highConf = 0;
    let sent = 0;
    let replied = 0;
    let interested = 0;
    let followUps = 0;
    let needsHuman = 0;
    for (const l of leads) {
      stageCounts[l.pipelineStage] = (stageCounts[l.pipelineStage] ?? 0) + 1;
      if (!l.humanDisqualified && l.totalScore >= 50) qualified++;
      if (l.humanConfirmedBusiness || l.website || l.mapsUrl) verifiedBusinesses++;
      if (l.primaryVerifyStatus === "Verified" || l.humanConfirmedContact) verifiedDecisionMakers++;
      if (l.primaryEmail) verifiedEmails++;
      if (l.confidenceLevel === "High") highConf++;
      for (const log of l.outreachLogs) if (log.status === "sent" && log.channel !== "system") sent++;
      if (l.repliedAt || l.cadenceStatus === "replied") replied++;
      if (l.pipelineStage === "interested" || (l.replyIntent?.startsWith("positive_") ?? false)) interested++;
      if (l.cadenceStatus === "active") followUps++;
      if (l.confidenceLevel === "Low" || !l.checkedByYou) needsHuman++;
    }
    return {
      discovered: leads.length,
      duplicatesRemoved: demoDataset === "healthcare_5" ? 2 : 14,
      qualified,
      disqualified: rejectedLeads.length,
      verifiedBusinesses,
      verifiedDecisionMakers,
      verifiedEmails,
      highConfidenceLeads: highConf,
      outreachReadyLeads: leads.filter((l) => l.totalScore >= 50 && (l.primaryEmail || l.primaryLinkedin || l.phone)).length,
      messagesSent: sent,
      messagesFailed: 0,
      repliesReceived: replied,
      interestedProspects: interested,
      followUpsScheduled: followUps,
      needsHumanIntervention: needsHuman,
      funnel: [
        { stage: "discovered", label: "Discovered", count: leads.length },
        { stage: "qualified", label: "Qualified", count: qualified },
        { stage: "verified", label: "Verified", count: verifiedBusinesses },
        { stage: "outreach_ready", label: "Outreach Ready", count: leads.length },
        { stage: "contacted", label: "Contacted", count: leads.filter((l) => !!l.emailSentAt || !!l.linkedinDmSentAt).length },
        { stage: "replied", label: "Replied", count: replied },
        { stage: "interested", label: "Interested", count: interested },
        { stage: "meeting", label: "Meeting", count: stageCounts.meeting },
        { stage: "deployment_opportunity", label: "Deployment Opportunity", count: stageCounts.deployment_opportunity },
      ],
    };
  }, [leads, rejectedLeads.length, demoDataset]);

  const inspectedLead = useMemo(() => leads.find((l) => l.id === inspectedLeadId) ?? null, [leads, inspectedLeadId]);
  const checkedCount = leads.filter((l) => l.checkedByYou).length;
  const sentCount = leads.filter((l) => !!l.emailSentAt || !!l.linkedinDmSentAt).length;
  const verificationAlertCount = leads.filter((l) => l.confidenceLevel === "Low" || (l.privacyFlags.length > 0 && !l.humanConfirmedBusiness)).length;
  const followUpCount = leads.filter((l) => l.cadenceStatus === "active").length;

  return (
    <DemoContext.Provider value={{ demo: true }}>
      <Frame
        mode="demo"
        onMode={onMode}
        onLanding={onLanding}
        demoDataset={demoDataset}
        onDemoDataset={handleSwitchDataset}
        status={{ ...DEMO_STATUS, daily }}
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
            demo
            leads={leads}
            runs={demoRuns}
            analytics={demoAnalytics}
            onGoStep={setStep}
            onSelectLead={(l, tab) => {
              setInspectedTab(tab || "intel");
              setInspectedLeadId(l.id);
            }}
            onOpenOutreach={(lead) => {
              setSelectedId(lead.id);
              setStep("outreach");
            }}
            onMarkContacted={(lead) =>
              applyLocalCorrection(lead.id, { pipelineStage: "contacted", editReason: "Marked contacted from Monday Action List" }, `Marked ${lead.companyName} as contacted in Demo Sandbox.`)
            }
            onTogglePriorityList={(lead, next) =>
              applyLocalCorrection(lead.id, { inPriorityList: next, editReason: "Priority list toggle in Demo Sandbox" }, next ? `Added ${lead.companyName} to Priority List.` : `Removed ${lead.companyName} from Priority List.`)
            }
          />
        )}

        {step === "runner" && (
          <DiscoveryRunnerStep
            demo
            settings={settings}
            leads={leads}
            runs={demoRuns}
            running={running}
            steps={pipelineSteps}
            onRunAgent={handleRunDemoAgent}
            onOpenPipeline={() => setStep("leads")}
            onOpenOutreach={() => setStep("outreach")}
            onSwitchToDemo={() => {}}
            onExportCsv={() => handleExportCsv("csv")}
          />
        )}

        {step === "leads" && (
          <RankedPipelineStep
            leads={leads}
            rejectedLeads={rejectedLeads}
            settings={settings}
            onToggleChecked={(lead, next) => applyLocalCorrection(lead.id, { checkedByYou: next, editReason: "Audit toggle in Demo" })}
            onSaveEditedByHand={(lead, note) => applyLocalCorrection(lead.id, { editedByHand: note, editReason: "Manual table audit note" }, `Updated audit note for ${lead.companyName}.`)}
            onExportCsv={() => handleExportCsv("csv")}
            onExportSheets={() => handleExportCsv("sheets")}
            onInspectLead={(l) => {
              setInspectedTab("intel");
              setInspectedLeadId(l.id);
            }}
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
            demo
            leads={leads}
            settings={settings}
            selectedId={selectedId}
            onSelect={setSelectedId}
            status={{ ...DEMO_STATUS, daily }}
            busyAction={busyAction}
            simulatedReplies={simulatedReplies}
            onSaveDraft={(id, subject, body) =>
              applyLocalCorrection(id, { outreachSubject: subject, openingOutreach: body, editReason: "Edited message in sample workspace" }, "Saved changes to message.")
            }
            onSendEmail={handleSendEmail}
            onSendLinkedinDm={handleSendLinkedinDm}
            onSendFollowUp={handleSendFollowUp}
            onRunDueFollowUps={async () => setToast({ msg: "Checked scheduled follow-ups in Sample Data." })}
            onMarkContacted={(lead) =>
              applyLocalCorrection(lead.id, { pipelineStage: "contacted", editReason: "Marked contacted in sample workspace" }, `Marked ${lead.companyName} as contacted.`)
            }
            onMarkReplied={(id) => applyLocalCorrection(id, { cadenceStatus: "replied", editReason: "Marked replied manually" }, "Marked as replied — follow-ups stopped.")}
            onSimulateReply={handleSimulateReply}
            onInspectLead={(l) => {
              setInspectedTab("intel");
              setInspectedLeadId(l.id);
            }}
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
            onRunDueFollowUps={async () => setToast({ msg: "Demo Sandbox: Checked all scheduled follow-ups." })}
            onSimulateReply={handleSimulateReply}
            onStopCadence={(id) => applyLocalCorrection(id, { cadenceStatus: "stopped", editReason: "Stopped sequence manually in Demo" }, "Sequence stopped.")}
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
            onApplyCorrection={(id, patch) => applyLocalCorrection(id, patch, "Saved confirmed details & updated learned rules.")}
            onToggleRule={handleToggleRule}
            onInspectLead={(l) => {
              setInspectedTab("intel");
              setInspectedLeadId(l.id);
            }}
          />
        )}

        {step === "analytics" && (
          <AnalyticsStep
            demo
            leads={leads}
            runs={demoRuns}
            learnedRules={learnedRules}
            duplicatesRemoved={demoAnalytics.duplicatesRemoved}
            rejectedCount={rejectedLeads.length}
            telemetry={null}
            onToggleRule={handleToggleRule}
            onSwitchToHealthcareDemo={() => {
              handleSwitchDataset("healthcare_5");
              setStep("leads");
            }}
          />
        )}

        {step === "history" && (
          <RunHistoryStep
            demo
            runs={demoRuns}
            onReopenRun={(runId) => {
              handleSwitchDataset(runId.includes("healthcare") ? "healthcare_5" : "repair_50");
              setStep("leads");
            }}
            onExportRunCsv={() => handleExportCsv("csv")}
            onGoRunner={() => setStep("runner")}
          />
        )}

        {step === "settings" && (
          <SettingsStep
            demo
            settings={settings}
            health={health}
            onTestIntegration={async (provider) => {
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
            }}
            onSaveSettings={async (next) => {
              setSettings((s) => ({ ...s, ...next }));
              setToast({ msg: "Updated modelling assumptions in Demo Sandbox." });
            }}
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
            onSaveHumanNotes={(id, notes) => applyLocalCorrection(id, { humanNotes: notes, editReason: "Updated verification notes" }, "Saved verification notes.")}
            onConfirmBusiness={(id) => applyLocalCorrection(id, { confirmBusiness: true, editReason: "Confirmed business in detail drawer" }, "Business confirmed.")}
            onConfirmContact={(id) => applyLocalCorrection(id, { confirmContact: true, editReason: "Confirmed contact in detail drawer" }, "Contact confirmed.")}
            onRejectBusiness={(id) => applyLocalCorrection(id, { rejectBusiness: true, editReason: "Disqualified in detail drawer" }, "Lead disqualified.")}
            onTogglePriorityList={(lead, next) =>
              applyLocalCorrection(lead.id, { inPriorityList: next, editReason: "Priority list toggle in detail drawer" }, next ? "Added to Priority List." : "Removed from Priority List.")
            }
          />
        )}
      </Frame>
    </DemoContext.Provider>
  );
}
