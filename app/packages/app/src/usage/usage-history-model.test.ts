import { describe, expect, it } from "vitest";
import type { UsageHistorySummary } from "@getpaseo/protocol/usage-history";
import {
  formatUsageHistoryError,
  formatUsageHistoryTokens,
  formatUsageHistoryUsd,
  summarizeUsageHistory,
  usageHistoryBucketLabel,
  usageHistoryByChat,
  usageHistoryByHourOfDay,
  usageHistoryByProject,
  usageHistoryChangePct,
  usageHistoryCostTypes,
  usageHistoryPreviousWindow,
  usageHistoryRangeWindow,
  usageHistorySeries,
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

  it("keeps all of All time on the chart instead of the last 30 used days", () => {
    const window = usageHistoryRangeWindow("all", new Date(2026, 11, 30, 12), "UTC");
    // 40 used days spread over a year and a half.
    const days = Array.from({ length: 40 }, (_, index) => ({
      bucket: new Date(Date.UTC(2025, 5, 1 + index * 14)).toISOString().slice(0, 10),
      costUsd: 1,
      tokens: 10,
    }));
    const series = usageHistorySeries(days, "all", window);
    expect(series.unit).toBe("month");
    expect(series.bars.length).toBeLessThanOrEqual(31);
    expect(series.bars[0]?.bucket).toBe("2025-06");
    expect(series.bars.at(-1)?.bucket).toBe("2026-12");
    expect(series.bars.reduce((sum, bar) => sum + bar.costUsd, 0)).toBe(40);
  });

  it("widens All time bars only as far as needed and keeps quiet periods", () => {
    const window = usageHistoryRangeWindow("all", new Date(2026, 11, 30, 12), "UTC");
    const one = (bucket: string) => [{ bucket, costUsd: 1, tokens: 1 }];
    expect(usageHistorySeries(one("2026-12-01"), "all", window)).toMatchObject({ unit: "day" });
    expect(usageHistorySeries(one("2026-12-01"), "all", window).bars).toHaveLength(30);
    const weekly = usageHistorySeries(one("2026-09-30"), "all", window);
    expect(weekly.unit).toBe("week");
    // Wednesday 2026-09-30 falls in the week of Monday 2026-09-28.
    expect(weekly.bars[0]).toEqual({ bucket: "2026-09-28", costUsd: 1, tokens: 1 });
    expect(usageHistorySeries(one("2020-01-01"), "all", window).unit).toBe("year");
    expect(usageHistorySeries([], "all", window).bars).toEqual([]);
  });

  it("fills every day of a short range and every hour of today", () => {
    const now = new Date(2026, 11, 30, 12, 30);
    const week = usageHistorySeries([], "7d", usageHistoryRangeWindow("7d", now, "UTC"));
    expect(week.bars.map((bar) => bar.bucket)).toEqual([
      "2026-12-24",
      "2026-12-25",
      "2026-12-26",
      "2026-12-27",
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
    ]);
    const today = usageHistorySeries([], "today", usageHistoryRangeWindow("today", now, "UTC"));
    expect(today.bars).toHaveLength(13);
    expect(today.bars.at(-1)?.bucket).toBe("2026-12-30T12");
    expect(usageHistoryBucketLabel("2026-03", "month")).toBe("3/26");
  });

  it("compares with the previous period up to the same time of day", () => {
    const now = new Date(2026, 11, 30, 12, 30);
    const window = usageHistoryRangeWindow("7d", now, "UTC");
    const previous = usageHistoryPreviousWindow("7d", window);
    expect(new Date(previous!.since)).toEqual(new Date(2026, 11, 17));
    expect(new Date(previous!.until)).toEqual(new Date(2026, 11, 23, 12, 30));
    expect(usageHistoryPreviousWindow("all", window)).toBeNull();
    expect(usageHistoryChangePct(15, 10)).toBe(50);
    expect(usageHistoryChangePct(5, 10)).toBe(-50);
    expect(usageHistoryChangePct(5, 0)).toBeNull();
  });

  it("breaks usage down by project, chat, cost type and hour of day", () => {
    const attributed: UsageHistorySummary = {
      ...summary,
      buckets: summary.buckets.map((bucket, index) =>
        Object.assign({}, bucket, {
          bucket: `${bucket.bucket}T0${index}`,
          project: index === 1 ? null : "p",
          agent: index === 1 ? null : "a",
          costUsd: index === 1 ? 5 : bucket.costUsd,
        }),
      ),
      projects: { p: { name: "Amble", root: null, remote: null } },
      agents: {
        a: {
          title: "Fix chart",
          provider: "claude",
          project: "p",
          workspace: null,
          parentId: null,
          archived: false,
        },
      },
    };
    expect(usageHistoryByProject(attributed).map(({ name, costUsd }) => [name, costUsd])).toEqual([
      ["Amble", 45],
      [null, 5],
    ]);
    expect(usageHistoryByChat(attributed)[0]).toMatchObject({ key: "a", name: "Fix chart" });
    // The second bucket costs 5 but only 2 of it is split by type.
    expect(usageHistoryCostTypes(attributed).map(({ type, costUsd }) => [type, costUsd])).toEqual([
      ["input", 9.5],
      ["cacheRead", 0],
      ["cacheWrite", 0],
      ["output", 37.5],
      ["other", 3],
    ]);
    const hours = usageHistoryByHourOfDay(attributed);
    expect(hours).toHaveLength(24);
    expect(hours.slice(0, 3).map((hour) => hour.costUsd)).toEqual([30, 5, 15]);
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
