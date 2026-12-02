// Reporting is available in new builds without a launch-environment setting.
// An explicit false keeps the development denial fixture available. This controls
// availability only; trusted IPC, live account and receiver checks still authorize.
export function isSafetyReportingEnabled(): boolean {
  // COMPAT(ambleEnvNames): the LYRE_ name is read until the dated removal.
  const value = process.env.AMBLE_SAFETY_REPORTS_ENABLED ?? process.env.LYRE_SAFETY_REPORTS_ENABLED;
  return value === undefined || value === "true";
}

export const REPORT_POLICY_TTL_MS = 30_000;
