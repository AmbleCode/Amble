// Model helpers for the Usage history tab. Scanner, pricing and aggregation logic is adapted
// from matchy233/paseo-token-tally (MIT, Copyright (c) 2026 Matchy); see THIRD_PARTY_NOTICES.md.
import {
  USAGE_HISTORY_READ_FAILED,
  type UsageHistoryProvider,
  type UsageHistorySummary,
  type UsageHistoryTokenTotals,
} from "@getpaseo/protocol/usage-history";

export type UsageHistoryRange = "today" | "7d" | "30d" | "all";

export const USAGE_HISTORY_RANGES: readonly {
  readonly value: UsageHistoryRange;
  readonly label: string;
}[] = [
  { value: "today", label: "Today" },
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "all", label: "All time" },
];

export const USAGE_HISTORY_PROVIDER_LABELS: Readonly<Record<UsageHistoryProvider, string>> = {
  claude: "Claude Code",
  codex: "Codex",
  antigravity: "Antigravity",
  pi: "Pi",
  grok: "Grok",
  muse: "Muse",
  opencode: "OpenCode",
  cursor: "Cursor",
};

export function localUsageTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

/** Keeps the stable diagnostic code in front of any host or transport error text. */
export function formatUsageHistoryError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.startsWith(USAGE_HISTORY_READ_FAILED)
    ? message
    : `${USAGE_HISTORY_READ_FAILED}: ${message}`;
}

export interface UsageHistoryWindow {
  readonly since: string;
  readonly until: string;
  readonly resolution: "day" | "hour";
  readonly timeZone: string;
}

export function usageHistoryRangeWindow(
  range: UsageHistoryRange,
  now = new Date(),
  timeZone = localUsageTimeZone(),
): UsageHistoryWindow {
  const until = now.toISOString();
  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();
  if (range === "today") {
    return {
      since: new Date(year, month, day).toISOString(),
      until,
      resolution: "hour",
      timeZone,
    };
  }
  if (range === "7d" || range === "30d") {
    const days = range === "7d" ? 7 : 30;
    return {
      since: new Date(year, month, day - (days - 1)).toISOString(),
      until,
      resolution: "day",
      timeZone,
    };
  }
  return {
    since: new Date(2000, 0, 1).toISOString(),
    until,
    resolution: "day",
    timeZone,
  };
}

export function usageHistoryTotalTokens(totals: UsageHistoryTokenTotals): number {
  // reasoningTokens is already included in outputTokens.
  return (
    totals.uncachedInputTokens +
    totals.cachedInputTokens +
    totals.cacheCreationTokens +
    totals.outputTokens
  );
}

export interface UsageHistoryProviderSummary {
  readonly provider: UsageHistoryProvider;
  readonly label: string;
  readonly tokens: number;
  readonly costUsd: number;
  readonly cacheSavingsUsd: number;
  readonly records: number;
}

export interface UsageHistoryModelSummary {
  readonly provider: UsageHistoryProvider;
  readonly providerLabel: string;
  readonly model: string;
  readonly tokens: number;
  readonly costUsd: number;
  readonly cacheSavingsUsd: number;
  readonly records: number;
}

export interface UsageHistoryBucketSummary {
  readonly bucket: string;
  readonly costUsd: number;
  readonly tokens: number;
}

export interface UsageHistoryTotals {
  readonly tokens: number;
  readonly costUsd: number;
  readonly cacheSavingsUsd: number;
  readonly records: number;
  readonly unpricedRecords: number;
  readonly resolution: UsageHistorySummary["resolution"];
  readonly pricingUnavailable: boolean;
  readonly providerSummaries: readonly UsageHistoryProviderSummary[];
  readonly modelSummaries: readonly UsageHistoryModelSummary[];
  readonly bucketSummaries: readonly UsageHistoryBucketSummary[];
}

function bucketLabelSort(left: string, right: string): number {
  return left.localeCompare(right);
}

/** Collapses daemon buckets into the totals and ranked breakdowns the tab renders. */
export function summarizeUsageHistory(summary: UsageHistorySummary): UsageHistoryTotals {
  let tokens = 0;
  let costUsd = 0;
  let cacheSavingsUsd = 0;
  let records = 0;
  let unpricedRecords = 0;
  const providers = new Map<UsageHistoryProvider, UsageHistoryProviderSummary>();
  const models = new Map<string, UsageHistoryModelSummary>();
  const buckets = new Map<string, UsageHistoryBucketSummary>();

  for (const bucket of summary.buckets) {
    const bucketTokens = usageHistoryTotalTokens(bucket.totals);
    tokens += bucketTokens;
    costUsd += bucket.costUsd;
    cacheSavingsUsd += bucket.cacheSavingsUsd;
    records += bucket.records;
    unpricedRecords += bucket.unpricedRecords;

    const providerLabel = USAGE_HISTORY_PROVIDER_LABELS[bucket.provider] ?? bucket.provider;
    const provider = providers.get(bucket.provider) ?? {
      provider: bucket.provider,
      label: providerLabel,
      tokens: 0,
      costUsd: 0,
      cacheSavingsUsd: 0,
      records: 0,
    };
    providers.set(bucket.provider, {
      ...provider,
      tokens: provider.tokens + bucketTokens,
      costUsd: provider.costUsd + bucket.costUsd,
      cacheSavingsUsd: provider.cacheSavingsUsd + bucket.cacheSavingsUsd,
      records: provider.records + bucket.records,
    });

    const modelKey = `${bucket.provider}\u0000${bucket.model}`;
    const model = models.get(modelKey) ?? {
      provider: bucket.provider,
      providerLabel,
      model: bucket.model,
      tokens: 0,
      costUsd: 0,
      cacheSavingsUsd: 0,
      records: 0,
    };
    models.set(modelKey, {
      ...model,
      tokens: model.tokens + bucketTokens,
      costUsd: model.costUsd + bucket.costUsd,
      cacheSavingsUsd: model.cacheSavingsUsd + bucket.cacheSavingsUsd,
      records: model.records + bucket.records,
    });

    const series = buckets.get(bucket.bucket) ?? {
      bucket: bucket.bucket,
      costUsd: 0,
      tokens: 0,
    };
    buckets.set(bucket.bucket, {
      ...series,
      costUsd: series.costUsd + bucket.costUsd,
      tokens: series.tokens + bucketTokens,
    });
  }

  const byCostThenTokens = <
    T extends { costUsd: number; tokens: number; label?: string; model?: string },
  >(
    left: T,
    right: T,
  ) =>
    right.costUsd - left.costUsd ||
    right.tokens - left.tokens ||
    (left.label ?? left.model ?? "").localeCompare(right.label ?? right.model ?? "");

  return {
    tokens,
    costUsd,
    cacheSavingsUsd,
    records,
    unpricedRecords,
    resolution: summary.resolution,
    pricingUnavailable: summary.pricing.status === "unavailable",
    providerSummaries: [...providers.values()].sort(byCostThenTokens),
    modelSummaries: [...models.values()].sort(byCostThenTokens),
    bucketSummaries: [...buckets.values()].sort((left, right) =>
      bucketLabelSort(left.bucket, right.bucket),
    ),
  };
}

export function formatUsageHistoryTokens(value: number): string {
  if (!Number.isFinite(value)) return "0";
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return Math.round(value).toString();
}

export function formatUsageHistoryUsd(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "$0.00";
  if (value < 0.001) return "<$0.001";
  if (value < 1) return `$${value.toFixed(3)}`;
  return `$${value.toFixed(2)}`;
}

/** Short axis label for a local day or hour bucket. */
export function usageHistoryBucketLabel(
  bucket: string,
  resolution: UsageHistorySummary["resolution"],
): string {
  if (resolution === "hour") {
    const hour = bucket.split("T")[1] ?? "";
    return `${hour}:00`;
  }
  const parts = bucket.split("-");
  return parts.length === 3 ? `${Number(parts[1])}/${Number(parts[2])}` : bucket;
}
