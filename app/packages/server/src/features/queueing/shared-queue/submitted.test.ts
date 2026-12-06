import { describe, expect, test, vi } from "vitest";
import type { AgentTimelineItem } from "../../../server/agent/agent-sdk-types.js";
import { SharedPendingQueue } from "./index.js";
import { createSubmittedCheck } from "./submitted.js";

const selected = {
  sourceId: "phone",
  agentId: "agent",
  itemId: "message",
  expectedText: "do the work",
};

function publish(queue: SharedPendingQueue) {
  queue.publish({
    sourceId: "phone",
    sourceLabel: "Phone",
    agentId: "agent",
    workspaceId: "workspace",
    agentLabel: "Conversation",
    items: [{ id: "message", text: "do the work", attachmentCount: 0 }],
  });
}

function queueWith(history: AgentTimelineItem[]) {
  const check = createSubmittedCheck(async () => history);
  return new SharedPendingQueue(Date.now, undefined, undefined, undefined, check);
}

const delivered: AgentTimelineItem = {
  type: "user_message",
  text: "do the work",
  clientMessageId: "shared:phone:message",
};

describe("a dispatch that throws after the prompt was handed over", () => {
  test("a selected send that finds its message in the history does not send it again", async () => {
    const queue = queueWith([delivered]);
    const dispatch = vi.fn().mockRejectedValue(new Error("the provider closed the stream"));
    try {
      publish(queue);
      await queue.send(selected, dispatch);
      expect(dispatch).toHaveBeenCalledTimes(1);
      expect(queue.snapshot().entries).toEqual([]);
      expect(queue.snapshot().retired).toEqual([
        { sourceId: "phone", agentId: "agent", id: "message" },
      ]);
    } finally {
      queue.close();
    }
  });

  test("a selected send whose message is not in the history fails and keeps the entry for a retry", async () => {
    const queue = queueWith([]);
    const dispatch = vi.fn().mockRejectedValue(new Error("the provider closed the stream"));
    try {
      publish(queue);
      await expect(queue.send(selected, dispatch)).rejects.toThrow(
        "the provider closed the stream",
      );
      expect(queue.snapshot().entries).toEqual([expect.objectContaining({ id: "message" })]);
    } finally {
      queue.close();
    }
  });

  test("the offline retry drops an entry the history already holds instead of sending it twice", async () => {
    const queue = queueWith([delivered]);
    const dispatch = vi.fn().mockRejectedValue(new Error("the provider closed the stream"));
    try {
      publish(queue);
      (queue as unknown as { dispatch: typeof dispatch }).dispatch = dispatch;
      queue.removeSource("phone");
      await vi.waitFor(() => expect(queue.snapshot().entries).toEqual([]));
      expect(dispatch).toHaveBeenCalledTimes(1);
    } finally {
      queue.close();
    }
  });

  test("a person's earlier prompt with the same words is not evidence that the entry was sent", async () => {
    const queue = queueWith([{ type: "user_message", text: "do the work" }]);
    const dispatch = vi.fn().mockRejectedValue(new Error("the provider closed the stream"));
    try {
      publish(queue);
      await expect(queue.send(selected, dispatch)).rejects.toThrow("closed the stream");
      expect(queue.snapshot().entries).toHaveLength(1);
    } finally {
      queue.close();
    }
  });

  test("a history that cannot be read counts as not sent", async () => {
    const check = createSubmittedCheck(async () => {
      throw new Error("no history");
    });
    const queue = new SharedPendingQueue(Date.now, undefined, undefined, undefined, check);
    try {
      publish(queue);
      await expect(
        queue.send(selected, vi.fn().mockRejectedValue(new Error("boom"))),
      ).rejects.toThrow("boom");
      expect(queue.snapshot().entries).toHaveLength(1);
    } finally {
      queue.close();
    }
  });
});
