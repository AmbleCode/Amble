import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildTaskModePrompt } from "@getpaseo/client/internal/task-mode";
import { expect, test } from "vitest";
import {
  createAgentMessageDelivery,
  createMemoryAgentMessageQueueStore,
} from "../../../server/agent/agent-messages/index.js";

test("a queued task-mode message is sent in a turn of its own", async () => {
  const home = await mkdtemp(join(tmpdir(), "queue-task-mode-"));
  const sent: string[][] = [];
  let running = true;
  const settled = new Set<(recipientId: string) => void>();
  const delivery = createAgentMessageDelivery({
    store: createMemoryAgentMessageQueueStore(),
    paseoHome: home,
    isRunning: () => running,
    recipientStatus: async () => ({ status: "active" }),
    subscribe: (listener) => {
      settled.add(listener);
      return () => settled.delete(listener);
    },
    dispatch: async (request) => {
      if (!request.admit()) throw new Error("The prompt was not admitted");
      sent.push([...request.messageIds]);
      running = true;
      return "turn_started";
    },
    onError: (error) => {
      throw error;
    },
  });
  const endTurn = () => {
    running = false;
    for (const listener of settled) listener("agent");
  };
  try {
    await delivery.start();
    const messages = [
      ["one", "tidy the notes"],
      ["two", buildTaskModePrompt({ mode: "plan", text: "plan the next step" })],
      ["three", "then report"],
    ] as const;
    for (const [messageId, text] of messages) {
      await delivery.enqueue({ recipientId: "agent", messageId, source: null, text });
    }
    for (let turn = 1; turn <= 3; turn += 1) {
      endTurn();
      await expect.poll(() => sent.length, { timeout: 15_000 }).toBe(turn);
    }
    expect(sent).toEqual([["one"], ["two"], ["three"]]);
  } finally {
    await delivery.close();
    await rm(home, { recursive: true, force: true });
  }
});
