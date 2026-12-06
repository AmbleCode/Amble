import { describe, expect, test, vi } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import {
  createAgentMessageDelivery,
  createMemoryAgentMessageQueueStore,
} from "../../../server/agent/agent-messages/index.js";
import { reportFailedAgentMessage } from "./index.js";

async function harness(failure: unknown) {
  const sent: { recipientId: string; prompt: unknown }[] = [];
  const delivery = createAgentMessageDelivery({
    store: createMemoryAgentMessageQueueStore(),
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
    text: "Do the report",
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

  test("says nothing about a withdrawn message", async () => {
    const { delivery, receipt, sent } = await harness(new Error("unused"));
    delivery.withdrawPending("recipient", () => true);
    await expect(receipt.dispatched).rejects.toThrow("Agent message withdrawn");
    await delivery.close();
    expect(sent).toEqual([]);
  });
});
