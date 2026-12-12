import type { CloudWorkspaceMeter } from "@getpaseo/protocol/cloud-workspaces";

/** What the Billing page knows about the account before it may read the meter. */
export type CloudUsageAccount = "loading" | "signed-out" | "unavailable" | "signed-in";

/**
 * Whether the account's verified billing state includes Amble Cloud. The meter reports the
 * service's allowance policy for any account it admits, so an allowance is shown only when this
 * says "included"; an unreadable billing state stays "unknown" and claims neither.
 */
export type CloudCoverage = "included" | "not-included" | "unknown";

export function cloudCoverage(
  cloudState: string | null | undefined,
  tier: string | null,
): CloudCoverage {
  if (cloudState === "included" || cloudState === "active" || cloudState === "ending")
    return "included";
  if (tier === "ai" || tier === "enterprise") return "included";
  if (tier === "free" || tier === "premium" || tier === "business") return "not-included";
  return "unknown";
}

const floorTo = (value: number, digits: number) =>
  Math.floor(value * 10 ** digits + 1e-9) / 10 ** digits;

/** Rounds down so usage is never overstated; a small non-zero amount never reads as zero. */
export function formatAmount(value: number, digits: number, locale?: string): string {
  const smallest = 1 / 10 ** digits;
  const format = (amount: number) =>
    amount.toLocaleString(locale, { maximumFractionDigits: digits });
  if (value > 0 && value < smallest) return `<${format(smallest)}`;
  return format(floorTo(value, digits));
}

export const formatHours = (seconds: number, locale?: string) =>
  formatAmount(seconds / 3600, 1, locale);

export function windowDays(meter: CloudWorkspaceMeter): number {
  return Math.round((Date.parse(meter.periodEnd) - Date.parse(meter.periodStart)) / 86_400_000);
}

export function hasCloudUsage(meter: CloudWorkspaceMeter): boolean {
  return meter.runningSeconds > 0 || meter.retainedStorageGiB > 0 || meter.retainedDisks > 0;
}

/** The running-time share of the included hours, or null when there is no allowance to compare. */
export function runningPercent(meter: CloudWorkspaceMeter, coverage: CloudCoverage): number | null {
  const included = meter.allowance?.runningSecondsPerMonth;
  if (coverage !== "included" || !included) return null;
  return Math.min(100, (100 * meter.runningSeconds) / included);
}
