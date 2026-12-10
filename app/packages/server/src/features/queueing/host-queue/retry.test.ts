import { describe, expect, it } from "vitest";
import type { AgentTimelineItem } from "../../../server/agent/agent-sdk-types.js";
import { AgentTurnStartRejectedError } from "../../../server/agent/agent-prompt.js";
import { createQueueRetry, type QueueRetryDependencies } from "./retry.js";

function harness() {
  const state = {
    held: true,
    busy: false,
    items: [
      { id: "one", text: "first", source: null, state: "queued" },
      { id: "two", text: "second", source: null, state: "queued" },
    ],
    history: [] as AgentTimelineItem[],
  };
  const promoted: string[] = [];
  const withdrawn: string[] = [];
  const timers: Array<{ run: () => void; delayMs: number; cancelled: boolean }> = [];
  const retry = createQueueRetry({
    delivery: () =>
      ({
        list: async () => ({ held: state.held, items: state.items }),
        promote: async (_agentId: string, id: string) => {
          promoted.push(id);
          return "promoted";
        },
        withdraw: async (_agentId: string, id: string) => {
          withdrawn.push(id);
          state.items = state.items.filter((item) => item.id !== id);
          return { status: "withdrawn" };
        },
      }) as unknown as ReturnType<QueueRetryDependencies["delivery"]>,
    readHistory: async () => state.history,
    isBusy: () => state.busy,
    onError: (error) => {
      throw error;
    },
    schedule: (run, delayMs) => {
      const timer = { run, delayMs, cancelled: false };
      timers.push(timer);
      return () => {
        timer.cancelled = true;
      };
    },
  });
  const fire = async () => {
    const timer = timers.at(-1)!;
    if (!timer.cancelled) timer.run();
    timer.cancelled = true;
    await new Promise((resolve) => setImmediate(resolve));
  };
  return { retry, state, promoted, withdrawn, timers, fire };
}

describe("queued delivery retry", () => {
  it("releases the held queue after a short wait", async () => {
    const { retry, timers, promoted, fire } = harness();
    retry.failed("agent", ["one"], new Error("provider unavailable"));
    expect(timers.map((timer) => timer.delayMs)).toEqual([5_000]);
    await fire();
    expect(promoted).toEqual(["two"]);
  });

  it("backs off and gives up after three attempts, keeping the message", async () => {
    const { retry, timers, promoted, state, fire } = harness();
    for (let failure = 0; failure < 4; failure += 1) {
      retry.failed("agent", ["one"], new Error("provider unavailable"));
      await fire();
    }
    expect(timers.map((timer) => timer.delayMs)).toEqual([5_000, 20_000, 60_000]);
    expect(promoted).toHaveLength(3);
    expect(state.items.map((item) => item.id)).toContain("one");
  });

  it("waits while a turn is open without using up an attempt", async () => {
    const { retry, timers, promoted, state, fire } = harness();
    state.busy = true;
    retry.failed("agent", ["one"], new Error("provider unavailable"));
    await fire();
    expect(promoted).toEqual([]);
    expect(timers.map((timer) => timer.delayMs)).toEqual([5_000, 5_000]);
    state.busy = false;
    await fire();
    expect(promoted).toEqual(["two"]);
  });

  it("does not send a message the conversation already holds", async () => {
    const { retry, state, promoted, withdrawn, fire } = harness();
    state.history = [{ type: "user_message", text: "first", clientMessageId: "one" }];
    retry.failed("agent", ["one"], new Error("provider unavailable"));
    await fire();
    expect(withdrawn).toEqual(["one"]);
    expect(promoted).toEqual(["two"]);
  });

  it("sends a refused message again although its rejected row is in the conversation", async () => {
    const { retry, state, promoted, withdrawn, fire } = harness();
    state.history = [{ type: "user_message", text: "first", clientMessageId: "one" }];
    retry.failed("agent", ["one"], new AgentTurnStartRejectedError("rate limited"));
    await fire();
    expect(withdrawn).toEqual([]);
    expect(promoted).toEqual(["two"]);
  });

  it("leaves a timed-out start to the person", () => {
    const { retry, timers } = harness();
    const aborted = new Error("start timed out");
    aborted.name = "AbortError";
    retry.failed("agent", ["one"], aborted);
    expect(timers).toEqual([]);
  });

  it("leaves the queue alone after a Stop", async () => {
    const { retry, promoted, fire } = harness();
    retry.failed("agent", ["one"], new Error("provider unavailable"));
    retry.stopped("agent");
    await fire();
    expect(promoted).toEqual([]);
  });

  it("does nothing once the person has dealt with the message", async () => {
    const { retry, state, promoted, fire } = harness();
    retry.failed("agent", ["one"], new Error("provider unavailable"));
    state.held = false;
    await fire();
    expect(promoted).toEqual([]);
  });
});
