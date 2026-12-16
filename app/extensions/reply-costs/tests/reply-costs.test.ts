import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { coverageLabel, todayLabel } from "../client/label";
import { parseCost, replyFrom } from "../server/reply";
import { createStore, summarize } from "../server/store";
import type { Reply } from "../shared/ledger";

const agent = { id: "a1", title: "Fix login", provider: "claude" };
const at = "2026-12-16T10:00:00.000Z";
const completed = (metrics: { label: string; value: string }[]) => ({
  type: "turn_completed",
  provider: "claude",
  metrics,
});

describe("replies", () => {
  test("keeps what the provider reported", () => {
    const event = completed([
      { label: "Model", value: "sonnet" },
      { label: "Tokens", value: "1.2k ↑ · 340 ↓" },
      { label: "Cache", value: "91%" },
      { label: "Cost", value: "$0.042" },
    ]);
    expect(replyFrom(event, agent, at)).toEqual({
      at,
      agentId: "a1",
      title: "Fix login",
      provider: "claude",
      model: "sonnet",
      tokens: "1.2k ↑ · 340 ↓",
      cache: "91%",
      cost: "$0.042",
      costUsd: 0.042,
    });
  });

  test("a reply without a reported cost has no cost", () => {
    const reply = replyFrom(completed([{ label: "Tokens", value: "9 ↑ · 1 ↓" }]), agent, at);
    expect(reply).toMatchObject({ cost: null, costUsd: null });
  });

  test("nothing is recorded without tokens or cost, or for a reply that did not complete", () => {
    expect(replyFrom(completed([{ label: "Elapsed", value: "3s" }]), agent, at)).toBeNull();
    expect(replyFrom({ type: "turn_completed" }, agent, at)).toBeNull();
    expect(replyFrom({ type: "turn_failed" }, agent, at)).toBeNull();
  });

  test.each([
    ["$0.042", 0.042],
    ["$1.27", 1.27],
    ["<$0.001", 0],
    ["free", null],
    ["about $3", null],
  ])("cost %s", (text, usd) => {
    expect(parseCost(text)).toBe(usd);
  });
});

const row = (when: string, costUsd: number | null): Reply => ({
  at: when,
  agentId: "a1",
  title: null,
  provider: "claude",
  model: null,
  tokens: "9 ↑ · 1 ↓",
  cache: null,
  cost: null,
  costUsd,
});

describe("totals", () => {
  test("adds only today's reported costs and says how many replies had one", () => {
    const summary = summarize(
      [row("2026-12-15T10:00:00.000Z", 5), row(at, 0.1), row(at, 0.2), row(at, null)],
      "2026-12-16T00:00:00.000Z",
    );
    expect(summary).toMatchObject({ replies: 3, priced: 2, costUsd: 0.3 });
    expect(summary.recent).toHaveLength(4);
    expect(todayLabel(summary)).toBe("$0.300");
    expect(coverageLabel(summary)).toBe("Cost from 2 of 3 replies; the rest reported none.");
  });

  test("no reported cost means no dollar figure at all", () => {
    const summary = summarize([row(at, null)], "2026-12-16T00:00:00.000Z");
    expect(summary.costUsd).toBeNull();
    expect(todayLabel(summary)).toBe("1 reply");
    expect(coverageLabel(summary)).toBeNull();
  });

  test("the ledger survives a restart", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "reply-costs-"));
    try {
      await createStore(directory).append(row(at, 0.5));
      expect(await createStore(directory).summary("2026-12-16T00:00:00.000Z")).toMatchObject({
        replies: 1,
        costUsd: 0.5,
      });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
