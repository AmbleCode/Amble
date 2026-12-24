import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, test, vi } from "vitest";
import {
  addBotCostReply,
  addDays,
  createBotCostHistoryStore,
  localDayKey,
  pruneBotCostDays,
  summarizeBotCostHistory,
} from "./bot-history.js";
import { startBotCostHistory } from "./bot-history-recorder.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

describe("Bot cost history store", () => {
  test("adds reported cost and keeps days where no provider reported one", () => {
    const day = "2026-12-16";
    const days = addBotCostReply([], { date: day, costUsd: 0.25 });
    expect(days).toEqual([{ date: day, replies: 1, priced: 1, costUsd: 0.25 }]);
    const withUnpriced = addBotCostReply(days, { date: day, costUsd: null });
    expect(withUnpriced[0]).toEqual({ date: day, replies: 2, priced: 1, costUsd: 0.25 });
    const onlyUnpriced = addBotCostReply([], { date: day, costUsd: null });
    expect(onlyUnpriced[0]).toEqual({ date: day, replies: 1, priced: 0, costUsd: null });
  });

  test("caps retention at 90 days", () => {
    const today = "2026-12-16";
    let days = addBotCostReply([], { date: addDays(today, -90), costUsd: 1 });
    days = addBotCostReply(days, { date: today, costUsd: 2 });
    expect(days.map((entry) => entry.date)).toEqual([today]);
    expect(pruneBotCostDays(days, today)).toHaveLength(1);
    const ninety = Array.from({ length: 95 }, (_, index) => ({
      date: addDays(today, index - 94),
      replies: 1,
      priced: 1,
      costUsd: 1,
    }));
    const kept = pruneBotCostDays(ninety, today);
    expect(kept).toHaveLength(90);
    expect(kept[0]?.date).toBe(addDays(today, -89));
    expect(kept[89]?.date).toBe(today);
  });

  test("summarizes only the requested window and local date", () => {
    const days = [
      { date: "2026-12-15", replies: 1, priced: 1, costUsd: 3 },
      { date: "2026-12-16", replies: 1, priced: 1, costUsd: 4 },
      { date: "2026-11-01", replies: 1, priced: 1, costUsd: 99 },
    ];
    expect(
      summarizeBotCostHistory(days, { days: 2, today: "2026-12-16" }).map((day) => day.date),
    ).toEqual(["2026-12-15", "2026-12-16"]);
    expect(localDayKey("2026-12-16T12:00:00.000Z")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test("persists, survives a restart, ignores corrupt files and deletes one Bot", async () => {
    const directory = await createTempDir("bot-cost-history-", { cleanup: "manual" });
    const corruptDirectory = await createTempDir("bot-cost-history-corrupt-", {
      cleanup: "manual",
    });
    try {
      const store = createBotCostHistoryStore(directory);
      await store.record({ botId: "bot-a", at: "2026-12-16T10:00:00.000Z", costUsd: 2 });
      await store.record({ botId: "bot-a", at: "2026-12-16T11:00:00.000Z", costUsd: 3 });
      await store.record({ botId: "bot-b", at: "2026-12-16T11:00:00.000Z", costUsd: null });
      const today = localDayKey("2026-12-16T12:00:00.000Z");
      const reopened = createBotCostHistoryStore(directory);
      const history = await reopened.read("bot-a", { today });
      expect(history.days).toContainEqual({
        date: today,
        replies: 2,
        priced: 2,
        costUsd: 5,
      });
      const unpriced = await reopened.read("bot-b", { today });
      expect(unpriced.days).toContainEqual({ date: today, replies: 1, priced: 0, costUsd: null });
      const files = await readdir(directory);
      expect(files).toHaveLength(2);

      const corruptStore = createBotCostHistoryStore(corruptDirectory);
      await corruptStore.record({ botId: "bot-c", at: "2026-12-16T10:00:00.000Z", costUsd: 1 });
      const [corruptFile] = await readdir(corruptDirectory);
      const corruptPath = path.join(corruptDirectory, corruptFile!);
      await writeFile(corruptPath, "{broken", "utf8");
      expect((await readFile(corruptPath, "utf8")).startsWith("{")).toBe(true);
      await expect(corruptStore.read("bot-c", { today })).resolves.toMatchObject({ days: [] });

      await reopened.remove("bot-a");
      await reopened.remove("bot-b");
      expect(await readdir(directory)).toEqual([]);
    } finally {
      await removeTempDir(directory);
      await removeTempDir(corruptDirectory);
    }
  });
});

describe("Bot cost history recorder", () => {
  test("records Bot replies only, including a second agent of the same Bot", async () => {
    type Listener = (event: unknown) => void;
    const listeners: Listener[] = [];
    const agents = new Map<string, unknown>([
      [
        "agent-a",
        { id: "agent-a", internal: false, provider: "claude", config: { title: "Bot A" } },
      ],
      [
        "agent-b",
        { id: "agent-b", internal: false, provider: "codex", config: { title: "Bot A" } },
      ],
      [
        "agent-other",
        { id: "agent-other", internal: false, provider: "claude", config: { title: "Ordinary" } },
      ],
      [
        "agent-internal",
        { id: "agent-internal", internal: true, provider: "claude", config: { title: "Hidden" } },
      ],
    ]);
    const record = vi.fn(async () => undefined);
    const warn = vi.fn();
    const stop = startBotCostHistory({
      store: {
        record,
        read: async (botId) => ({ botId, days: [] }),
        remove: async () => undefined,
      },
      agentManager: {
        subscribe(callback: Listener) {
          listeners.push(callback);
          return () => {
            const index = listeners.indexOf(callback);
            if (index >= 0) listeners.splice(index, 1);
          };
        },
        getAgent: (id: string) => agents.get(id),
      } as never,
      resolveBotId: async (agentId) =>
        agentId.startsWith("agent-") && agentId !== "agent-other" ? "bot-a" : null,
      warn,
      now: () => "2026-12-16T10:00:00.000Z",
    });
    const emit = (agentId: string, metrics?: { label: string; value: string }[]) => {
      for (const listener of listeners) {
        listener({
          type: "agent_stream",
          agentId,
          event: { type: "turn_completed", provider: "claude", metrics },
        });
      }
    };
    emit("agent-a", [
      { label: "Tokens", value: "10" },
      { label: "Cost", value: "$0.42" },
    ]);
    emit("agent-b", [{ label: "Tokens", value: "10" }]);
    emit("agent-other", [
      { label: "Tokens", value: "10" },
      { label: "Cost", value: "$9" },
    ]);
    emit("agent-internal", [
      { label: "Tokens", value: "10" },
      { label: "Cost", value: "$9" },
    ]);
    await vi.waitFor(() => expect(record).toHaveBeenCalledTimes(2));
    expect(record).toHaveBeenCalledWith({
      botId: "bot-a",
      at: "2026-12-16T10:00:00.000Z",
      costUsd: 0.42,
    });
    expect(record).toHaveBeenCalledWith({
      botId: "bot-a",
      at: "2026-12-16T10:00:00.000Z",
      costUsd: null,
    });
    expect(warn).not.toHaveBeenCalled();
    stop();
    expect(listeners).toHaveLength(0);
  });
});
