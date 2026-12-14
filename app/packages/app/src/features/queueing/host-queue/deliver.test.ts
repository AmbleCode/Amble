import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHeldDelivery, type HeldPorts } from "./deliver";
import { holdMessage, moveHeld, readHeld, releaseHeldHost } from "./hold";

const target = { serverId: "host", agentId: "agent" };

function setup(overrides: Partial<HeldPorts> = {}) {
  const host = { ready: true, queue: true, busy: false };
  const queued: string[] = [];
  const sent: string[] = [];
  const ports: HeldPorts = {
    isReady: () => host.ready,
    canQueueOnHost: () => host.queue,
    isAgentBusy: () => host.busy,
    queueOnHost: async (_target, message) => {
      queued.push(message.id);
    },
    sendDirect: async (_target, message) => {
      sent.push(message.id);
    },
    ...overrides,
  };
  return { delivery: createHeldDelivery(ports), host, queued, sent };
}

function hold(id: string): void {
  holdMessage(target, { id, text: id, attachments: [], taskMode: "agent" });
}

const ids = () => readHeld(target).map((message) => message.id);

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  releaseHeldHost("host");
  vi.useRealTimers();
});

describe("messages held on this device", () => {
  it("keeps them while disconnected and hands them to the host queue on reconnect", async () => {
    const { delivery, host, queued } = setup();
    host.ready = false;
    hold("one");
    hold("two");
    await delivery.flush(target);
    expect(ids()).toEqual(["one", "two"]);

    host.ready = true;
    await delivery.flush(target);
    expect(queued).toEqual(["one", "two"]);
    expect(ids()).toEqual([]);
    delivery.close();
  });

  it("on a host without a queue, sends one per idle turn", async () => {
    const { delivery, host, sent } = setup();
    host.queue = false;
    host.busy = true;
    hold("one");
    hold("two");
    await delivery.flush(target);
    expect(sent).toEqual([]);

    host.busy = false;
    await delivery.flush(target);
    expect(sent).toEqual(["one"]);
    expect(ids()).toEqual(["two"]);
    delivery.close();
  });

  it("keeps a failed message and retries it with backoff", async () => {
    let failures = 1;
    const queued: string[] = [];
    const { delivery } = setup({
      queueOnHost: async (_target, message) => {
        if (failures-- > 0) throw new Error("host busy");
        queued.push(message.id);
      },
    });
    hold("one");
    await delivery.flush(target);
    expect(readHeld(target)).toMatchObject([{ id: "one", attempts: 1, error: "host busy" }]);

    await vi.advanceTimersByTimeAsync(5_000);
    expect(queued).toEqual(["one"]);
    expect(ids()).toEqual([]);
    delivery.close();
  });

  it("stops retrying after three refusals and starts again on reconnect", async () => {
    let attempts = 0;
    const { delivery } = setup({
      queueOnHost: async () => {
        attempts += 1;
        throw new Error("refused");
      },
    });
    hold("one");
    await delivery.flush(target);
    await vi.advanceTimersByTimeAsync(200_000);
    expect(attempts).toBe(4);
    expect(ids()).toEqual(["one"]);

    delivery.reconnected("host");
    await vi.advanceTimersByTimeAsync(0);
    expect(attempts).toBe(5);
    delivery.close();
  });

  it("drops a message the host says it already has", async () => {
    const { delivery } = setup({
      queueOnHost: async () => {
        throw new Error("agent_request_key_conflict");
      },
    });
    hold("one");
    await delivery.flush(target);
    expect(ids()).toEqual([]);
    delivery.close();
  });

  it("hands them over in the order the person moved them to", async () => {
    const { delivery, queued } = setup();
    for (const id of ["one", "two", "three"]) hold(id);
    expect(moveHeld(target, "three", "one")).toBe(true);
    expect(moveHeld(target, "one", null)).toBe(true);
    expect(moveHeld(target, "gone", null)).toBe(false);
    expect(ids()).toEqual(["three", "two", "one"]);
    await delivery.flush(target);
    expect(queued).toEqual(["three", "two", "one"]);
    delivery.close();
  });

  it("keeps the message being handed over out of reach after it is moved", async () => {
    let finish = () => {};
    const { delivery } = setup({
      queueOnHost: () => new Promise<void>((resolve) => (finish = resolve)),
    });
    hold("one");
    hold("two");
    void delivery.flush(target);
    moveHeld(target, "two", "one");
    expect(delivery.take(target, "one")).toBeNull();
    expect(delivery.take(target, "two")).not.toBeNull();
    finish();
    delivery.close();
  });

  it("forgets a removed host's messages", () => {
    const { delivery } = setup();
    hold("one");
    delivery.clearHost("host");
    expect(ids()).toEqual([]);
    delivery.close();
  });
});
