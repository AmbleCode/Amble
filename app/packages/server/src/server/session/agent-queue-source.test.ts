import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { PersistedQueuedMessage } from "../agent/agent-messages/index.js";
import { createAgentQueueBackend, STEER_ROW_DELAY_MS } from "./agent-queue-source.js";

const args = { agentId: "parent" };

function record(
  id: string,
  overrides: Partial<PersistedQueuedMessage> = {},
): PersistedQueuedMessage {
  return {
    id,
    recipientId: "parent",
    seq: 1,
    enqueuedAt: new Date().toISOString(),
    text: id,
    attachments: [],
    source: { kind: "agent-notification", agentId: "worker", event: "finished" },
    urgency: "steer",
    held: false,
    state: "queued",
    ...overrides,
  } as PersistedQueuedMessage;
}

function createQueue(records: PersistedQueuedMessage[]) {
  return createAgentQueueBackend({
    agentMessages: {
      list: async () => ({ held: false, items: records }),
      onChange: () => () => {},
    },
  });
}

async function shownIds(queue: ReturnType<typeof createQueue>): Promise<string[]> {
  const result = await queue.read(args, undefined);
  return JSON.stringify(result).match(/(?<="id":")[^"]+/g) ?? [];
}

describe("an agent's pending steer in the queue collection", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test("appears once it has waited, without another queue change", async () => {
    const queue = createQueue([record("steer")]);
    const frames: string[] = [];
    queue.subscribe(args, (frame) => frames.push(JSON.stringify(frame)));
    expect(await shownIds(queue)).toEqual([]);

    await vi.advanceTimersByTimeAsync(STEER_ROW_DELAY_MS - 1);
    expect(frames.join()).not.toContain('"steer"');
    await vi.advanceTimersByTimeAsync(1);
    await queue.flush(args);

    expect(frames.join()).toContain('"steering":true');
    expect(await shownIds(queue)).toEqual(["steer"]);
    queue.close();
  });

  test("delays nothing else", async () => {
    const queue = createQueue([
      record("human", { source: null, urgency: null }),
      record("human-steer", { source: null }),
      record("queued-notice", { urgency: null }),
      record("held", { held: true }),
      record("fresh"),
    ]);

    expect(await shownIds(queue)).toEqual(["human", "human-steer", "queued-notice", "held"]);
    queue.close();
    expect(vi.getTimerCount()).toBe(0);
  });
});
