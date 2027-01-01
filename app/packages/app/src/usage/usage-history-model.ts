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

/**
 * The same stretch one period earlier, ending at the same local time of day, so a part-finished
 * period is compared with the same part of the one before. All time has nothing before it.
 */
export function usageHistoryPreviousWindow(
  range: UsageHistoryRange,
  window: UsageHistoryWindow,
): UsageHistoryWindow | null {
  if (range === "all") return null;
  const days = range === "today" ? 1 : range === "7d" ? 7 : 30;
  const shift = (instant: string) => {
    const date = new Date(instant);
    date.setDate(date.getDate() - days);
    return date.toISOString();
  };
  return { ...window, since: shift(window.since), until: shift(window.until) };
}

/** Percent change from the previous period; null when there is nothing to compare against. */
export function usageHistoryChangePct(current: number, previous: number): number | null {
  return previous > 0 ? Math.round(((current - previous) / previous) * 100) : null;
}

export type UsageHistoryBarUnit = "hour" | "day" | "week" | "month" | "year";

export interface UsageHistorySeries {
  readonly unit: UsageHistoryBarUnit;
  readonly bars: readonly UsageHistoryBucketSummary[];
}

/** The most bars the trend chart shows; longer histories use wider bars instead of dropping time. */
const MAX_BARS = 31;
const DAY_MS = 86_400_000;

const pad = (value: number) => String(value).padStart(2, "0");

/** The viewer's local calendar day, held as a UTC instant so day arithmetic ignores DST. */
function localDayMs(instant: string): number {
  const date = new Date(instant);
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
}

const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function barKey(day: string, unit: UsageHistoryBarUnit): string {
  if (unit === "year") return day.slice(0, 4);
  if (unit === "month") return day.slice(0, 7);
  if (unit !== "week") return day;
  const ms = Date.parse(`${day}T00:00:00Z`);
  // Weeks start on Monday.
  return dayKey(ms - ((new Date(ms).getUTCDay() + 6) % 7) * DAY_MS);
}

function dayBarKeys(firstMs: number, lastMs: number, unit: UsageHistoryBarUnit): string[] {
  const keys = new Set<string>();
  for (let ms = firstMs; ms <= lastMs; ms += DAY_MS) keys.add(barKey(dayKey(ms), unit));
  return [...keys];
}

/**
 * The trend chart's bars for the whole range, quiet periods included. All time starts at the first
 * day with usage and widens its bars (week, month, year) until the whole history fits.
 */
export function usageHistorySeries(
  buckets: readonly UsageHistoryBucketSummary[],
  range: UsageHistoryRange,
  window: UsageHistoryWindow,
): UsageHistorySeries {
  const empty = (bucket: string) => ({ bucket, costUsd: 0, tokens: 0 });
  if (window.resolution === "hour") {
    const day = dayKey(localDayMs(window.since));
    const held = new Map(buckets.map((bucket) => [bucket.bucket, bucket]));
    const hours = new Date(window.until).getHours() + 1;
    return {
      unit: "hour",
      bars: Array.from({ length: hours }, (_, hour) => {
        const key = `${day}T${pad(hour)}`;
        return held.get(key) ?? empty(key);
      }),
    };
  }
  const lastMs = localDayMs(window.until);
  let firstMs = localDayMs(window.since);
  if (range === "all") {
    const first = buckets[0];
    if (!first) return { unit: "day", bars: [] };
    firstMs = Date.parse(`${first.bucket}T00:00:00Z`);
  }
  let unit: UsageHistoryBarUnit = "day";
  let keys = dayBarKeys(firstMs, lastMs, unit);
  for (const wider of ["week", "month", "year"] as const) {
    if (keys.length <= MAX_BARS) break;
    unit = wider;
    keys = dayBarKeys(firstMs, lastMs, unit);
  }
  const bars = new Map(keys.map((key) => [key, empty(key)]));
  for (const bucket of buckets) {
    const key = barKey(bucket.bucket, unit);
    const bar = bars.get(key) ?? empty(key);
    bars.set(key, {
      bucket: key,
      costUsd: bar.costUsd + bucket.costUsd,
      tokens: bar.tokens + bucket.tokens,
    });
  }
  return { unit, bars: [...bars.values()].sort((a, b) => a.bucket.localeCompare(b.bucket)) };
}

export interface UsageHistorySlice {
  /** Stable row key; empty for usage the host could not attribute. */
  readonly key: string;
  /** Null when unattributed, or when the chat has no title. */
  readonly name: string | null;
  readonly costUsd: number;
  readonly tokens: number;
}

function sliceUsage(
  summary: UsageHistorySummary,
  keyOf: (bucket: UsageHistorySummary["buckets"][number]) => string,
  nameOf: (key: string) => string | null,
): UsageHistorySlice[] {
  const slices = new Map<string, UsageHistorySlice>();
  for (const bucket of summary.buckets) {
    const key = keyOf(bucket);
    const held = slices.get(key) ?? { key, name: nameOf(key), costUsd: 0, tokens: 0 };
    slices.set(key, {
      ...held,
      costUsd: held.costUsd + bucket.costUsd,
      tokens: held.tokens + usageHistoryTotalTokens(bucket.totals),
    });
  }
  return [...slices.values()].sort((a, b) => b.costUsd - a.costUsd || b.tokens - a.tokens);
}

export function usageHistoryByProject(summary: UsageHistorySummary): UsageHistorySlice[] {
  return sliceUsage(
    summary,
    (bucket) => bucket.project ?? "",
    (key) => summary.projects?.[key]?.name ?? null,
  );
}

export function usageHistoryByChat(summary: UsageHistorySummary): UsageHistorySlice[] {
  return sliceUsage(
    summary,
    (bucket) => bucket.agent ?? "",
    (key) => summary.agents?.[key]?.title ?? null,
  );
}

export type UsageHistoryCostType = "input" | "cacheRead" | "cacheWrite" | "output" | "other";

/**
 * Estimated cost and tokens by kind of token. `other` is cost a provider reported as one figure,
 * which has no split.
 */
export function usageHistoryCostTypes(
  summary: UsageHistorySummary,
): { type: UsageHistoryCostType; costUsd: number; tokens: number | null }[] {
  const cost = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 };
  const tokens = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 };
  let total = 0;
  for (const bucket of summary.buckets) {
    total += bucket.costUsd;
    cost.input += bucket.categoryCostUsd.input;
    cost.cacheRead += bucket.categoryCostUsd.cacheRead;
    cost.cacheWrite += bucket.categoryCostUsd.cacheWrite;
    cost.output += bucket.categoryCostUsd.output;
    tokens.input += bucket.totals.uncachedInputTokens;
    tokens.cacheRead += bucket.totals.cachedInputTokens;
    tokens.cacheWrite += bucket.totals.cacheCreationTokens;
    tokens.output += bucket.totals.outputTokens;
  }
  const rows: { type: UsageHistoryCostType; costUsd: number; tokens: number | null }[] = (
    ["input", "cacheRead", "cacheWrite", "output"] as const
  ).map((type) => ({ type, costUsd: cost[type], tokens: tokens[type] }));
  const other = total - cost.input - cost.cacheRead - cost.cacheWrite - cost.output;
  // Below a cent it is rounding in the per-bucket split.
  if (other >= 0.01) rows.push({ type: "other", costUsd: other, tokens: null });
  return rows;
}

/** An hourly summary folded onto the 24 hours of the day. */
export function usageHistoryByHourOfDay(summary: UsageHistorySummary): UsageHistoryBucketSummary[] {
  const hours = Array.from({ length: 24 }, (_, hour) => ({
    bucket: pad(hour),
    costUsd: 0,
    tokens: 0,
  }));
  for (const bucket of summary.buckets) {
    const hour = hours[Number(bucket.bucket.split("T")[1] ?? Number.NaN)];
    if (!hour) continue;
    hour.costUsd += bucket.costUsd;
    hour.tokens += usageHistoryTotalTokens(bucket.totals);
  }
  return hours;
}

/** Short axis label for a trend bar. A week is labelled by its Monday. */
export function usageHistoryBucketLabel(bucket: string, unit: UsageHistoryBarUnit): string {
  if (unit === "hour") {
    const hour = bucket.split("T")[1] ?? "";
    return `${hour}:00`;
  }
  const parts = bucket.split("-");
  if (unit === "month") return `${Number(parts[1])}/${parts[0]?.slice(2) ?? ""}`;
  return parts.length === 3 ? `${Number(parts[1])}/${Number(parts[2])}` : bucket;
}
