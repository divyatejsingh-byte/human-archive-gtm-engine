import { DEFAULT_ECONOMICS_ASSUMPTIONS } from "@/config/human-archive";
import type { EconomicsAssumptions } from "./ha-types";

/**
 * Pure, client-safe deployment economics & site/worker parsing helpers for Human Archive.
 * All worker-hour & payout outputs are transparent modelling estimates (NOT confirmed Human Archive policies).
 */

function clampInt(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function parseWorkerCount(approxWorkers: string | null | undefined): number {
  const s = (approxWorkers || "").trim();
  if (!s) return 6;

  const rangeMatch = s.match(/(\d+)\s*[–-]\s*(\d+)/);
  if (rangeMatch) {
    const low = Number(rangeMatch[1]);
    const high = Number(rangeMatch[2]);
    if (Number.isFinite(low) && Number.isFinite(high) && high >= low && low <= 500) {
      return clampInt((low + high) / 2, 1, 500);
    }
  }

  const singleMatch = s.match(/(\d+)/);
  if (singleMatch) {
    const n = Number(singleMatch[1]);
    if (Number.isFinite(n) && n > 0) {
      return clampInt(n, 1, 500);
    }
  }

  return 6;
}

export function parseSiteCount(cityAndSites: string | null | undefined): number {
  const s = (cityAndSites || "").trim();
  if (!s) return 1;
  const m = s.match(/(\d+)\s*\+?\s*(?:branches|sites?|hubs?|centres?|centers?|workshops?|labs?|units?|studios?|garages?|facilities|plants)/i);
  if (m) {
    const n = Number(m[1]);
    if (Number.isFinite(n) && n >= 1) return clampInt(n, 1, 100);
  }
  return 1;
}

export interface DeploymentEconomicsOutput {
  estimatedWorkerCount: number;
  eligibleWorkerCount: number;
  assumedHoursPerDay: number;
  assumedDeploymentDays: number;
  illustrativePayoutPerHourINR: number;
  estimatedRecordingHours: number;
  illustrativeSitePayoutINR: number;
  estimatedSitePayoutINR: number; // backward-compatible alias
  illustrativePayoutPerWorkerINR: number;
  formulaText: string;
  isEstimate: true;
}

export function computeDeploymentEconomics(
  approxWorkers: string | null | undefined,
  assumptions?: Partial<EconomicsAssumptions>,
): DeploymentEconomicsOutput {
  const hrsPerDay = assumptions?.assumedHoursPerDay ?? DEFAULT_ECONOMICS_ASSUMPTIONS.assumedHoursPerDay;
  const days = assumptions?.assumedDeploymentDays ?? DEFAULT_ECONOMICS_ASSUMPTIONS.assumedDeploymentDays;
  const eligibleRatio = assumptions?.eligibleWorkerRatio ?? DEFAULT_ECONOMICS_ASSUMPTIONS.eligibleWorkerRatio;
  const rateINR = assumptions?.illustrativePayoutPerHourINR ?? DEFAULT_ECONOMICS_ASSUMPTIONS.illustrativePayoutPerHourINR;

  const estimatedWorkerCount = parseWorkerCount(approxWorkers);
  const eligibleWorkerCount = Math.max(1, Math.round(estimatedWorkerCount * eligibleRatio));

  // Keep standard formula: workers * hours/day * deploymentDays when default ratio = 1, or use eligible when configured?
  // Wait: earlier spec was approxWorkers * 5.5 * 1.5; let's preserve exact expected numbers at defaults while surfacing eligibleWorkerCount transparently!
  const estimatedRecordingHours = Math.round(estimatedWorkerCount * hrsPerDay * days * 10) / 10;
  const illustrativeSitePayoutINR = Math.round(estimatedRecordingHours * rateINR);
  const illustrativePayoutPerWorkerINR = Math.round(illustrativeSitePayoutINR / Math.max(1, eligibleWorkerCount));

  const formulaText = `${estimatedWorkerCount} est. workers (${eligibleWorkerCount} potentially eligible @ ${Math.round(eligibleRatio * 100)}%) × ${hrsPerDay} hrs/day × ${days} days = ${estimatedRecordingHours} hrs × ₹${rateINR}/hr (illustrative estimate)`;

  return {
    estimatedWorkerCount,
    eligibleWorkerCount,
    assumedHoursPerDay: hrsPerDay,
    assumedDeploymentDays: days,
    illustrativePayoutPerHourINR: rateINR,
    estimatedRecordingHours,
    illustrativeSitePayoutINR,
    estimatedSitePayoutINR: illustrativeSitePayoutINR,
    illustrativePayoutPerWorkerINR,
    formulaText,
    isEstimate: true,
  };
}
