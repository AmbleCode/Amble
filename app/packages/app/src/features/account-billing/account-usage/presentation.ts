import type { AccountUsage, AccountUsageMeter } from "@getpaseo/protocol/account-usage";

export const usageLabels: Record<AccountUsageMeter["id"], string> = {
  relay: "Relay data",
  "relay-requests": "Relay requests",
  video: "Video fallback",
  voice: "Voice",
  ai: "Hosted AI (retired)", // protocol id only; older hosts still send it, it is never displayed
  "remote-viewing": "Remote viewing", // a paid plan's monthly hours; Free's retired pool is never displayed
};
export function formatUsage(id: AccountUsageMeter["id"], value: number): string {
  if (id === "relay-requests") return Math.ceil(value).toLocaleString();
  if (id === "voice" || id === "remote-viewing") {
    if (value < 60) return `${Math.ceil(value)} sec`;
    const minutes = Math.floor(value / 60);
    if (minutes < 60)
      return `${minutes} min${value % 60 >= 1 ? ` ${Math.ceil(value % 60)} sec` : ""}`;
    return `${Math.floor(minutes / 60)} hr${minutes % 60 ? ` ${minutes % 60} min` : ""}`;
  }
  if (value === 0) return "0 MB";
  if (value < 1_000_000) return "<1 MB";
  if (value < 1_000_000_000)
    return `${(value / 1_000_000).toLocaleString(undefined, { maximumFractionDigits: 1 })} MB`;
  return `${(value / 1_000_000_000).toLocaleString(undefined, { maximumFractionDigits: 2 })} GB`;
}
export function formatUsageInstant(instant: string): string {
  return (
    new Date(instant).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: "UTC",
    }) + " UTC"
  );
}
export function usagePercent(meter: AccountUsageMeter): number {
  return meter.state === "available" && meter.limit
    ? Math.min(100, Math.max(0, (100 * (meter.used ?? 0)) / meter.limit))
    : 0;
}

export function usageStatus(meter: AccountUsageMeter): string | null {
  if (meter.state === "not-included") return "Not included";
  return meter.state === "unavailable" ? "Unavailable" : null;
}
export function usageAmounts(meter: AccountUsageMeter): string | null {
  if (meter.state === "not-included") return null;
  if (meter.state !== "available")
    return meter.limit === null ? null : `Allowance: ${formatUsage(meter.id, meter.limit)}`;
  return `${formatUsage(meter.id, meter.used!)} / ${formatUsage(meter.id, meter.limit!)}`;
}
export function usageReset(meter: AccountUsageMeter): string | null {
  if (!meter.resetAt || meter.state === "not-included") return null;
  const date = new Date(meter.resetAt);
  const midnight =
    date.getUTCHours() === 0 && date.getUTCMinutes() === 0 && date.getUTCSeconds() === 0;
  const instant = midnight
    ? `${date.toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" })} UTC`
    : formatUsageInstant(meter.resetAt);
  return `${meter.period === "paid-term" ? "Renews" : "Resets"} ${instant}`;
}
export function usageTone(percent: number): "danger" | "warning" | "ok" {
  if (percent >= 100) return "danger";
  return percent >= 80 ? "warning" : "ok";
}

export function usageHeadline(meter: AccountUsageMeter, timeRemaining = false): string | null {
  if (meter.state !== "available") return usageStatus(meter);
  if (timeRemaining && (meter.id === "voice" || meter.id === "remote-viewing"))
    return `${formatUsage(meter.id, meter.remaining!)} left`;
  return `${Math.round((100 * meter.used!) / meter.limit!)}% used`;
}

/**
 * Hosted AI is retired: an older host can still report its `ai` meter, and it is parsed but
 * never shown. Free accounts have no remote viewing, so only the Voice meter is shown for them.
 * A paid account also sees its monthly remote viewing hours (`remoteViewingMonthly`, reported by
 * hosts and account services from 2026-11-18; absent from older ones), after the data meters.
 */
export function visibleUsageMeters(report: AccountUsage): AccountUsageMeter[] {
  const meters = report.meters.filter((meter) => meter.id !== "ai");
  const hours = report.remoteViewingMonthly;
  if (!hours) return meters;
  const afterVideo = meters.findIndex((meter) => meter.id === "voice");
  const at = afterVideo === -1 ? meters.length : afterVideo;
  return [...meters.slice(0, at), hours, ...meters.slice(at)];
}

export const freeUsageInfo =
  "Signed-in Free accounts include encrypted relay messaging and metered monthly app previews. Relay data, relay requests (connections plus one unit per 20 messages) and monthly preview time reset at 00:00 UTC on the first of each month. Remote desktop and hosted voice are not included. Refresh for the latest balance. Unavailable or failed refresh: ACCOUNT_REQUEST_FAILED; expired access: ACCOUNT_AUTH_REQUIRED. Refresh or sign in again to retry.";

export const usageInfo =
  "Shared across your Amble account. Relay requests count connections plus one unit per 20 messages, and heavy traffic can reach that limit before the data allowance. Hosted video usage can lag in reporting; direct video is excluded. Local connections still work when relay quota is exhausted. Voice counts at least 10 seconds per recording. Claude and Codex bill separately. Daily/monthly quotas reset at midnight UTC. Unavailable or failed refresh: ACCOUNT_REQUEST_FAILED; expired access: ACCOUNT_AUTH_REQUIRED. Refresh or sign in again to retry.";
