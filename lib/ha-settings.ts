import { DEFAULT_APP_SETTINGS } from "@/config/human-archive";
import { db } from "./db";
import type { AppSettingsRecord } from "./ha-types";

export async function getAppSettings(): Promise<AppSettingsRecord> {
  try {
    const row = await db.appSettings.upsert({
      where: { id: "singleton" },
      create: { id: "singleton", ...DEFAULT_APP_SETTINGS },
      update: {},
    });
    return {
      defaultIndustry: row.defaultIndustry,
      defaultCities: row.defaultCities,
      defaultTargetCount: row.defaultTargetCount,
      minWorkerThreshold: row.minWorkerThreshold,
      weightTaskRichness: row.weightTaskRichness,
      weightSiteScale: row.weightSiteScale,
      weightDecisionSpeed: row.weightDecisionSpeed,
      weightContactVerif: row.weightContactVerif,
      confidenceHighMin: row.confidenceHighMin,
      confidenceMediumMin: row.confidenceMediumMin,
      assumedHoursPerDay: row.assumedHoursPerDay,
      assumedDeploymentDays: row.assumedDeploymentDays,
      eligibleWorkerRatio: row.eligibleWorkerRatio,
      illustrativePayoutPerHourINR: row.illustrativePayoutPerHourINR,
      followUpDay1: row.followUpDay1,
      followUpDay2: row.followUpDay2,
      dailyEmailCap: row.dailyEmailCap,
      dailyDmCap: row.dailyDmCap,
      safeDemoModeUi: row.safeDemoModeUi,
    };
  } catch {
    return { ...DEFAULT_APP_SETTINGS };
  }
}

export async function updateAppSettings(patch: Partial<AppSettingsRecord>): Promise<AppSettingsRecord> {
  const current = await getAppSettings();
  const next = { ...current, ...patch };
  const weightSum = next.weightTaskRichness + next.weightSiteScale + next.weightDecisionSpeed + next.weightContactVerif;
  if (weightSum !== 100) {
    throw new Error(`Business Fit scoring weights must sum to 100 (received ${weightSum}).`);
  }

  const row = await db.appSettings.upsert({
    where: { id: "singleton" },
    create: { id: "singleton", ...next },
    update: next,
  });

  return {
    defaultIndustry: row.defaultIndustry,
    defaultCities: row.defaultCities,
    defaultTargetCount: row.defaultTargetCount,
    minWorkerThreshold: row.minWorkerThreshold,
    weightTaskRichness: row.weightTaskRichness,
    weightSiteScale: row.weightSiteScale,
    weightDecisionSpeed: row.weightDecisionSpeed,
    weightContactVerif: row.weightContactVerif,
    confidenceHighMin: row.confidenceHighMin,
    confidenceMediumMin: row.confidenceMediumMin,
    assumedHoursPerDay: row.assumedHoursPerDay,
    assumedDeploymentDays: row.assumedDeploymentDays,
    eligibleWorkerRatio: row.eligibleWorkerRatio,
    illustrativePayoutPerHourINR: row.illustrativePayoutPerHourINR,
    followUpDay1: row.followUpDay1,
    followUpDay2: row.followUpDay2,
    dailyEmailCap: row.dailyEmailCap,
    dailyDmCap: row.dailyDmCap,
    safeDemoModeUi: row.safeDemoModeUi,
  };
}
