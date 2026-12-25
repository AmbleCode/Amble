import Constants from "expo-constants";

// Serialized by app.config.js from AMBLE_SAFETY_REPORTS_ENABLED, including Electron/web.
export function isSafetyReportingEnabled(): boolean {
  return Constants.expoConfig?.extra?.ambleSafetyReportsEnabled === true;
}

export const REPORT_POLICY_TTL_MS = 30_000;
