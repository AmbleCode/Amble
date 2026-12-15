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
    await expect.poll(() => timers.length).toBe(1);
    expect(await delivery.list("agent")).toMatchObject({ held: true, items: [{ id: "one" }] });

    timers[0]!();
    await expect.poll(() => sent).toEqual([["one"]]);
    await expect.poll(async () => (await delivery.list("agent")).items).toEqual([]);
  } finally {
    retry.close();
    await delivery.close();
    await rm(home, { recursive: true, force: true });
  }
});
