// Cases follow hermes-agent apps/desktop/src/app/chat/composer/queue-slot.test.tsx (MIT): a Send now
// whose answer was lost is settled from the owner's receipt, and never sent again.
// hermes-conduit: lost Steer receipt.
import { describe, expect, it } from "vitest";
import { AgentQueueHostDisconnectedError } from "@/agent-queue/model";
import type { AgentQueueSnapshot } from "@/agent-queue";
import { QueuedSendUnconfirmedError, reconcileLostPromote, sendQueuedMessageNow } from "./actions";

type Row = AgentQueueSnapshot["items"][number];

function fakeQueue(initial: { status?: AgentQueueSnapshot["status"]; rows: Array<Partial<Row>> }) {
  let snapshot: AgentQueueSnapshot = {
    status: initial.status ?? "ready",
    held: false,
    items: initial.rows as Row[],
    busy: new Set(),
  };
  const listeners = new Set<() => void>();
  let promotes = 0;
  const model = {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    promote: async () => {
      promotes += 1;
      throw new Error("request timed out");
    },
  };
  return {
    model,
    promotes: () => promotes,
    publish(next: Partial<AgentQueueSnapshot>) {
      snapshot = { ...snapshot, ...next };
      for (const listener of listeners) listener();
    },
  };
}

const queuedRow = { id: "m1", state: "queued" } as const;

describe("a Send now whose answer was lost (hermes-conduit)", () => {
  it("is quiet when the queue shows the message is already being sent", async () => {
    const queue = fakeQueue({ rows: [{ id: "m1", state: "dispatching" as const }] });
    await expect(
      sendQueuedMessageNow({ model: queue.model, messageId: "m1", sendBehavior: "interrupt" }),
    ).resolves.toBeUndefined();
    expect(queue.promotes()).toBe(1);
  });

  it("is quiet when the message already left the queue", async () => {
    const queue = fakeQueue({ rows: [] });
    await expect(
      sendQueuedMessageNow({ model: queue.model, messageId: "m1", sendBehavior: "interrupt" }),
    ).resolves.toBeUndefined();
  });

  it("learns that it landed from the queue's next update, and never sends again", async () => {
    const queue = fakeQueue({ rows: [queuedRow] });
    const sending = sendQueuedMessageNow({
      model: queue.model,
      messageId: "m1",
      sendBehavior: "steer",
      receiptWaitMs: 1000,
    });
    await Promise.resolve();
    queue.publish({ items: [{ id: "m1", state: "dispatching" } as Row] });
    await expect(sending).resolves.toBeUndefined();
    expect(queue.promotes()).toBe(1);
  });

  it("keeps the failure when the queue still holds the message", async () => {
    const queue = fakeQueue({ rows: [queuedRow] });
    await expect(
      sendQueuedMessageNow({
        model: queue.model,
        messageId: "m1",
        sendBehavior: "steer",
        receiptWaitMs: 5,
      }),
    ).rejects.toThrow("request timed out");
    expect(queue.promotes()).toBe(1);
  });

  it.each(["stale", "retrying", "error", "loading"] as const)(
    "reports delivery unconfirmed when the queue is %s",
    async (status) => {
      const queue = fakeQueue({ status, rows: [queuedRow] });
      await expect(
        sendQueuedMessageNow({ model: queue.model, messageId: "m1", sendBehavior: "steer" }),
      ).rejects.toBeInstanceOf(QueuedSendUnconfirmedError);
      expect(queue.promotes()).toBe(1);
    },
  );

  it("does not read the queue when nothing was sent", async () => {
    const queue = fakeQueue({ rows: [] });
    queue.model.promote = async () => {
      throw new AgentQueueHostDisconnectedError();
    };
    await expect(
      sendQueuedMessageNow({ model: queue.model, messageId: "m1", sendBehavior: "steer" }),
    ).rejects.toBeInstanceOf(AgentQueueHostDisconnectedError);
  });

  it("reconcileLostPromote only reads", async () => {
    const queue = fakeQueue({ rows: [queuedRow] });
    expect(await reconcileLostPromote({ model: queue.model, messageId: "m1", waitMs: 5 })).toBe(
      "still_queued",
    );
    expect(queue.promotes()).toBe(0);
  });
});
