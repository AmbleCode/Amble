import { describe, expect, it } from "vitest";
import { createWatchSendQueue, WATCH_QUEUE_TTL_MS } from "./queue";

function fixture() {
  let now = 1_000;
  let id = 0;
  const queue = createWatchSendQueue(
    () => now,
    () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`,
  );
  return {
    queue,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

const input = {
  targetKey: '["host","agent"]',
  identity: "connection:project",
  text: "Make it green",
  messageId: "10000000-0000-4000-8000-000000000001",
};

describe("watch send queue", () => {
  it("holds one note per chat and reports its expiry", () => {
    const f = fixture();
    const entry = f.queue.enqueue(input);
    expect(entry).toMatchObject({ text: "Make it green", messageId: input.messageId });
    expect(entry?.expiresAt).toBe(1_000 + WATCH_QUEUE_TTL_MS);
    expect(
      f.queue.enqueue({ ...input, messageId: "10000000-0000-4000-8000-000000000002" }),
    ).toBeNull();
    expect(f.queue.size()).toBe(1);
  });

  it("allows different chats and enforces the overall cap", () => {
    const f = fixture();
    for (let index = 0; index < 8; index += 1) {
      expect(
        f.queue.enqueue({
          ...input,
          targetKey: `["host","agent-${index}"]`,
          messageId: `10000000-0000-4000-8000-0000000000${index}`,
        }),
      ).not.toBeNull();
    }
    expect(
      f.queue.enqueue({
        ...input,
        targetKey: '["host","agent-9"]',
        messageId: "10000000-0000-4000-8000-000000000009",
      }),
    ).toBeNull();
  });

  it("expires without sending and reports the expired entry once", () => {
    const f = fixture();
    f.queue.enqueue(input);
    f.advance(WATCH_QUEUE_TTL_MS);
    expect(f.queue.forTarget(input.targetKey)).toBeNull();
    expect(f.queue.ready()).toEqual([]);
    expect(f.queue.takeExpired().map((entry) => entry.messageId)).toEqual([input.messageId]);
    expect(f.queue.takeExpired()).toEqual([]);
  });

  it("cancels by id and clears", () => {
    const f = fixture();
    const entry = f.queue.enqueue(input);
    expect(f.queue.cancel("not-a-queue-id")).toBeNull();
    expect(f.queue.cancel(entry!.id)?.messageId).toBe(input.messageId);
    expect(f.queue.size()).toBe(0);
    f.queue.enqueue(input);
    f.queue.clear();
    expect(f.queue.size()).toBe(0);
  });
});
