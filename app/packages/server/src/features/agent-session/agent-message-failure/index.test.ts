import { describe, expect, test, vi } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import {
  createAgentMessageDelivery,
  createMemoryAgentMessageQueueStore,
} from "../../../server/agent/agent-messages/index.js";
import { reportFailedAgentMessage } from "./index.js";

/**
 * A refused command can never be delivered, so the queue drops it. A refused prompt is kept and
 * held instead.
 */
async function harness(failure: unknown, text = "/report") {
  const sent: { recipientId: string; prompt: unknown }[] = [];
  const delivery = createAgentMessageDelivery({
    store: createMemoryAgentMessageQueueStore(),
    // Commands are offered beside a running turn.
    isRunning: (recipientId) => recipientId === "recipient" && text.startsWith("/"),
    tryRunOutOfBand: async (batch) => {
      if (batch.recipientId === "recipient" && String(batch.prompt).includes("/report")) {
        throw failure;
      }
      return false;
    },
    dispatch: async (batch) => {
      if (batch.recipientId === "recipient") throw failure;
      sent.push({ recipientId: batch.recipientId, prompt: batch.prompt });
      return "turn_started";
    },
    onError: () => undefined,
    schedule: (_delay, callback) => {
      const timer = setTimeout(callback, 0);
      return () => clearTimeout(timer);
    },
  });
  const receipt = await delivery.enqueue({
    recipientId: "recipient",
    text,
    source: { kind: "agent-message", agentId: "sender" },
  });
  reportFailedAgentMessage({
    dispatched: receipt.dispatched,
    messages: () => delivery,
    senderId: "sender",
    recipientId: "recipient",
    messageId: receipt.messageId,
    logger: createTestLogger(),
  });
  return { delivery, receipt, sent };
}

describe("reportFailedAgentMessage", () => {
  test("tells the sender why a queued message was dropped", async () => {
    const { receipt, sent } = await harness(new Error("provider refused the resume"));
    await expect(receipt.dispatched).rejects.toThrow("provider refused the resume");
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.recipientId).toBe("sender");
    expect(sent[0]!.prompt).toContain('event="errored"');
    expect(sent[0]!.prompt).toContain(`Your message ${receipt.messageId} to agent recipient`);
    expect(sent[0]!.prompt).toContain("provider refused the resume");
  });

  test("says nothing about a message kept for later after a refused delivery", async () => {
    const { delivery, receipt, sent } = await harness(
      new Error("provider refused the resume"),
      "Do the report",
    );
    await vi.waitFor(async () =>
      expect(await delivery.list("recipient")).toMatchObject({
        held: true,
        items: [{ id: receipt.messageId }],
      }),
    );
    await delivery.close();
    expect(sent).toEqual([]);
  });

  test("says nothing about a withdrawn message", async () => {
    const { delivery, receipt, sent } = await harness(new Error("unused"));
    delivery.withdrawPending("recipient", () => true);
    await expect(receipt.dispatched).rejects.toThrow("Agent message withdrawn");
    await delivery.close();
    expect(sent).toEqual([]);
  });
});
