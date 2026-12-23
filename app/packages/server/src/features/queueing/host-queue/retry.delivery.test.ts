import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import {
  createAgentMessageDelivery,
  createMemoryAgentMessageQueueStore,
  type AgentMessageDelivery,
} from "../../../server/agent/agent-messages/index.js";
import { createQueueRetry } from "./retry.js";

test("a queued message whose delivery fails once is delivered by the retry", async () => {
  const home = await mkdtemp(join(tmpdir(), "queue-retry-"));
  const sent: string[][] = [];
  const timers: Array<() => void> = [];
  let failures = 1;
  const delivery: AgentMessageDelivery = createAgentMessageDelivery({
    store: createMemoryAgentMessageQueueStore(),
    paseoHome: home,
    isRunning: () => false,
    recipientStatus: async () => ({ status: "active" }),
    dispatch: async (request) => {
      if (!request.admit()) throw new Error("The prompt was not admitted");
      if (failures-- > 0) throw new Error("provider unavailable");
      sent.push([...request.messageIds]);
      return "turn_started";
    },
    onError: (error, batch) => retry.failed(batch.recipientId, batch.messageIds, error),
  });
  const retry = createQueueRetry({
    delivery: () => delivery,
    readHistory: async () => [],
    isBusy: () => false,
    onError: (error) => {
      throw error;
    },
    schedule: (run) => {
      timers.push(run);
      return () => {};
    },
  });
  try {
    await delivery.start();
    await delivery.enqueue({
      recipientId: "agent",
      messageId: "one",
      source: null,
      text: "do the next thing",
    });
    await expect.poll(() => timers.length, { timeout: 10_000 }).toBe(1);
    expect(await delivery.list("agent")).toMatchObject({ held: true, items: [{ id: "one" }] });

    timers[0]!();
    await expect.poll(() => sent, { timeout: 10_000 }).toEqual([["one"]]);
    await expect
      .poll(async () => (await delivery.list("agent")).items, { timeout: 10_000 })
      .toEqual([]);
  } finally {
    retry.close();
    await delivery.close();
    await rm(home, { recursive: true, force: true });
  }
});

test("a saved retry wait resumes after a daemon restart", async () => {
  const home = await mkdtemp(join(tmpdir(), "queue-retry-restart-"));
  const store = createMemoryAgentMessageQueueStore();
  const timers: Array<{ run: () => void; delayMs: number }> = [];
  const sent: string[][] = [];
  let failures = 1;
  const createDelivery = (
    onError: (
      error: unknown,
      batch: { recipientId: string; messageIds: readonly string[] },
    ) => void,
    onRestored?: (agentId: string, records: unknown[]) => void,
  ): AgentMessageDelivery =>
    createAgentMessageDelivery({
      store,
      paseoHome: home,
      isRunning: () => false,
      recipientStatus: async () => ({ status: "active" }),
      ...(onRestored ? { onRestored } : {}),
      dispatch: async (request) => {
        if (!request.admit()) throw new Error("The prompt was not admitted");
        if (failures-- > 0) throw new Error("provider unavailable");
        sent.push([...request.messageIds]);
        return "turn_started";
      },
      onError,
    });
  let firstRetry: ReturnType<typeof createQueueRetry> | undefined;
  let secondRetry: ReturnType<typeof createQueueRetry> | undefined;
  try {
    const first = createDelivery((error, batch) =>
      firstRetry?.failed(batch.recipientId, batch.messageIds, error),
    );
    firstRetry = createQueueRetry({
      delivery: () => first,
      readHistory: async () => [],
      isBusy: () => false,
      onError: (error) => {
        throw error;
      },
      schedule: (run, delayMs) => {
        timers.push({ run, delayMs });
        return () => {};
      },
    });
    await first.start();
    await first.enqueue({
      recipientId: "agent",
      messageId: "one",
      source: null,
      text: "do the next thing",
    });
    await expect
      .poll(async () => (await first.list("agent")).items[0]?.retry, { timeout: 10_000 })
      .toMatchObject({ attempt: 1 });
    firstRetry.close();
    await first.close();

    const second = createDelivery(
      (error, batch) => secondRetry?.failed(batch.recipientId, batch.messageIds, error),
      (agentId, records) => secondRetry?.resumed(agentId, records as never),
    );
    secondRetry = createQueueRetry({
      delivery: () => second,
      readHistory: async () => [],
      isBusy: () => false,
      onError: (error) => {
        throw error;
      },
      now: () => Date.now(),
      schedule: (run, delayMs) => {
        timers.push({ run, delayMs });
        return () => {};
      },
    });
    await second.start();
    await expect.poll(() => timers.length, { timeout: 10_000 }).toBe(2);
    expect(timers[1]!.delayMs).toBeLessThanOrEqual(5_000);
    timers[1]!.run();
    await expect.poll(() => sent, { timeout: 10_000 }).toEqual([["one"]]);
    await expect
      .poll(async () => (await second.list("agent")).items, { timeout: 10_000 })
      .toEqual([]);
    await second.close();
  } finally {
    firstRetry?.close();
    secondRetry?.close();
    await rm(home, { recursive: true, force: true });
  }
});
