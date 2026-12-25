import type { UsageHistorySummary } from "@getpaseo/protocol/usage-history";
import { describe, expect, it } from "vitest";
import { botUsageCsv, botUsageRows, estimatedCost, groupUsage } from "./tokens-model";

const bucket = (agent: string | null, model: string, unpriced = 0) => ({
  bucket: "2026-12-20",
  provider: "claude" as const,
  model,
  agent,
  totals: {
    uncachedInputTokens: 10,
    cachedInputTokens: 20,
    cacheCreationTokens: 5,
    outputTokens: 7,
    reasoningTokens: 0,
  },
  costUsd: unpriced ? 0 : 0.5,
  categoryCostUsd: { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 },
  cacheSavingsUsd: 0,
  records: 1,
  unpricedRecords: unpriced,
});

const summary = {
  buckets: [
    bucket("chat", "a"),
    bucket("child", "a"),
    bucket("other", "a"),
    bucket(null, "a"),
    bucket("chat", "b", 1),
  ],
  agents: { child: { parentId: "chat" }, other: { parentId: null } },
} as unknown as UsageHistorySummary;

const data = {
  dots: [{ id: "bot", name: "=Scout" }],
  chats: [{ serverId: "host", agentId: "chat", dotId: "bot" }],
} as unknown as Parameters<typeof botUsageRows>[1];

describe("Bot token usage", () => {
  const rows = botUsageRows(summary, data, "host");

  it("counts a Bot's chats and the agents they started, by model", () => {
    expect(groupUsage(rows, (row) => row.model)).toEqual([
      expect.objectContaining({ key: "a", input: 70, cacheRead: 40, cacheWrite: 10, output: 14 }),
      expect.objectContaining({ key: "b", input: 35, output: 7 }),
    ]);
    expect(botUsageRows(summary, data, "another-host")).toEqual([]);
  });

  it("estimates cost only where a price is known", () => {
    expect(estimatedCost(rows, "2026-12-14", "2026-12-20")).toBe(1);
    expect(
      estimatedCost(
        rows.filter((row) => row.model === "b"),
        "2026-12-14",
        "2026-12-20",
      ),
    ).toBeNull();
  });

  it("writes CSV without formulas and leaves unknown cost blank", () => {
    const csv = botUsageCsv(rows).split("\r\n");
    expect(csv).toHaveLength(3);
    expect(csv[1]).toContain(`"'=Scout"`);
    expect(csv[2]!.endsWith(',""')).toBe(true);
  });
});
