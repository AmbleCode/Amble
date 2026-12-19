import { describe, expect, it } from "vitest";
import type { UsageHistorySummary } from "@getpaseo/protocol/usage-history";
import {
  formatUsageHistoryError,
  formatUsageHistoryTokens,
  formatUsageHistoryUsd,
  summarizeUsageHistory,
  usageHistoryBucketLabel,
  usageHistoryRangeWindow,
} from "./usage-history-model";

const totals = (uncachedInputTokens: number, outputTokens: number) => ({
  uncachedInputTokens,
  cachedInputTokens: 0,
  cacheCreationTokens: 0,
  outputTokens,
  reasoningTokens: 0,
});

const summary: UsageHistorySummary = {
  readAt: "2026-12-18T00:00:00.000Z",
  resolution: "day",
  timeZone: "UTC",
  buckets: [
    {
      bucket: "2026-12-17",
      provider: "claude",
      model: "claude-opus-5-5",
      totals: totals(1_000_000, 1_000_000),
      costUsd: 30,
      categoryCostUsd: { input: 5, cacheRead: 0, cacheWrite: 0, output: 25 },
      cacheSavingsUsd: 1.5,
      records: 2,
      unpricedRecords: 0,
    },
    {
      bucket: "2026-12-17",
      provider: "codex",
      model: "gpt-6.2-sol",
      totals: totals(2_000_000, 0),
      costUsd: 2,
      categoryCostUsd: { input: 2, cacheRead: 0, cacheWrite: 0, output: 0 },
      cacheSavingsUsd: 0.9,
      records: 1,
      unpricedRecords: 0,
    },
    {
      bucket: "2026-12-16",
      provider: "claude",
      model: "claude-opus-5-5",
      totals: totals(500_000, 500_000),
      costUsd: 15,
      categoryCostUsd: { input: 2.5, cacheRead: 0, cacheWrite: 0, output: 12.5 },
      cacheSavingsUsd: 0.5,
      records: 1,
      unpricedRecords: 1,
    },
  ],
  sources: [
    { provider: "claude", status: "ok", sessions: 2, scannedFiles: 2, message: null },
    { provider: "codex", status: "ok", sessions: 1, scannedFiles: 1, message: null },
  ],
  pricing: { status: "fresh", fetchedAt: null, knownModels: 3 },
  scanDurationMs: 12,
};

describe("usage history model", () => {
  it("builds local range windows with hourly buckets for today", () => {
    const now = new Date(2026, 11, 18, 15, 30);
    const today = usageHistoryRangeWindow("today", now, "America/Chicago");
    expect(today.resolution).toBe("hour");
    expect(today.timeZone).toBe("America/Chicago");
    expect(new Date(today.since).getHours()).toBe(0);
    expect(new Date(today.since).getDate()).toBe(18);

    const week = usageHistoryRangeWindow("7d", now, "UTC");
    expect(week.resolution).toBe("day");
    expect(new Date(week.since).getDate()).toBe(12);

    const all = usageHistoryRangeWindow("all", now, "UTC");
    expect(new Date(all.since).getFullYear()).toBe(2000);
  });

  it("totals tokens, cost, savings and ranks providers, models and days", () => {
    const result = summarizeUsageHistory(summary);
    expect(result.tokens).toBe(5_000_000);
    expect(result.costUsd).toBe(47);
    expect(result.cacheSavingsUsd).toBe(2.9);
    expect(result.records).toBe(4);
    expect(result.unpricedRecords).toBe(1);
    expect(
      result.providerSummaries.map(({ provider, tokens, costUsd }) => [provider, tokens, costUsd]),
    ).toEqual([
      ["claude", 3_000_000, 45],
      ["codex", 2_000_000, 2],
    ]);
    expect(result.modelSummaries.map(({ model, tokens }) => [model, tokens])).toEqual([
      ["claude-opus-5-5", 3_000_000],
      ["gpt-6.2-sol", 2_000_000],
    ]);
    expect(result.bucketSummaries).toEqual([
      { bucket: "2026-12-16", costUsd: 15, tokens: 1_000_000 },
      { bucket: "2026-12-17", costUsd: 32, tokens: 4_000_000 },
    ]);
  });

  it("formats compact token counts, small costs and bucket labels", () => {
    expect(formatUsageHistoryTokens(999)).toBe("999");
    expect(formatUsageHistoryTokens(1_500)).toBe("1.5K");
    expect(formatUsageHistoryTokens(2_000_000)).toBe("2.0M");
    expect(formatUsageHistoryUsd(0)).toBe("$0.00");
    expect(formatUsageHistoryUsd(0.0004)).toBe("<$0.001");
    expect(formatUsageHistoryUsd(0.25)).toBe("$0.250");
    expect(formatUsageHistoryUsd(12.5)).toBe("$12.50");
    expect(usageHistoryBucketLabel("2026-12-17", "day")).toBe("12/17");
    expect(usageHistoryBucketLabel("2026-12-17T09", "hour")).toBe("09:00");
  });

  it("prefixes read failures with the stable diagnostic code once", () => {
    expect(formatUsageHistoryError(new Error("scan failed"))).toBe(
      "USAGE_HISTORY_READ_FAILED: scan failed",
    );
    expect(formatUsageHistoryError("USAGE_HISTORY_READ_FAILED: scan failed")).toBe(
      "USAGE_HISTORY_READ_FAILED: scan failed",
    );
  });
});
