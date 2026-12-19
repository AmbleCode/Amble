import { describe, expect, it } from "vitest";
import type { AgentTimelineItem } from "../../../server/agent/agent-sdk-types.js";
import { AgentTurnStartRejectedError } from "../../../server/agent/agent-prompt.js";
import type { QueuedMessageRetry } from "../../../server/agent/agent-messages/index.js";
import { createQueueRetry, QUEUE_RETRY_DELAYS_MS, type QueueRetryDependencies } from "./retry.js";

const NOW = Date.parse("2026-12-17T10:00:00.000Z");

function harness() {
  const state = {
    held: true,
    busy: false,
    now: NOW,
    historyError: null as Error | null,
    errors: [] as unknown[],
    items: [
      {
        id: "one",
        text: "first",
        source: null,
        state: "queued",
        retry: undefined as QueuedMessageRetry | undefined,
      },
      {
        id: "two",
        text: "second",
        source: null,
        state: "queued",
        retry: undefined as QueuedMessageRetry | undefined,
      },
    ],
    history: [] as AgentTimelineItem[],
  };
  const promoted: string[] = [];
  const withdrawn: string[] = [];
  const setRetryCalls: Array<{ ids: readonly string[]; retry: QueuedMessageRetry | null }> = [];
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
        setRetry: async (
          _agentId: string,
          ids: readonly string[],
          value: QueuedMessageRetry | null,
        ) => {
          setRetryCalls.push({ ids: [...ids], retry: value });
          for (const id of ids) {
            const item = state.items.find((entry) => entry.id === id);
            if (item) item.retry = value ?? undefined;
          }
        },
      }) as unknown as ReturnType<QueueRetryDependencies["delivery"]>,
    readHistory: async () => {
      if (state.historyError) throw state.historyError;
      return state.history;
    },
    isBusy: () => state.busy,
    onError: (error) => {
      state.errors.push(error);
    },
    now: () => state.now,
    schedule: (run, delayMs) => {
      const timer = { run, delayMs, cancelled: false };
      timers.push(timer);
      return () => {
        timer.cancelled = true;
      };
    },
  });
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  const fire = async () => {
    const timer = timers.at(-1)!;
    if (!timer.cancelled) timer.run();
    timer.cancelled = true;
    await flush();
    await flush();
  };
  return { retry, state, promoted, withdrawn, setRetryCalls, timers, fire, flush };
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

  it("saves the attempt count and next attempt time with the queued message", async () => {
    const { retry, state, flush } = harness();
    retry.failed("agent", ["one"], new Error("provider unavailable"));
    await flush();
    expect(state.items[0]?.retry).toEqual({
      attempt: 1,
      nextAt: new Date(NOW + QUEUE_RETRY_DELAYS_MS[0]).toISOString(),
    });
    expect(state.items[1]?.retry).toBeUndefined();
  });

  it("says the message needs the person once the attempts are used up", async () => {
    const { retry, state, fire, flush } = harness();
    for (let failure = 0; failure < 4; failure += 1) {
      retry.failed("agent", ["one"], new Error("provider unavailable"));
      await flush();
      if (failure < 3) await fire();
    }
    expect(state.items[0]?.retry).toEqual({ attempt: 3, needsReview: "attempts_exhausted" });
  });

  it("picks the saved wait up again after a restart", async () => {
    const { retry, state, timers, promoted, flush } = harness();
    const nextAt = new Date(NOW + 15_000).toISOString();
    state.items[0]!.retry = { attempt: 2, nextAt };
    retry.resumed("agent", state.items);

    expect(timers.map((timer) => timer.delayMs)).toEqual([15_000]);
    await flush();
    expect(promoted).toEqual([]);
    // A failure after the restart backs off from the saved attempt instead of starting over.
    timers[0]!.run();
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    expect(promoted).toEqual(["two"]);
  });

  it("does not retry a message waiting for the person after a restart", () => {
    const { retry, state, timers } = harness();
    state.items[0]!.retry = { attempt: 3, needsReview: "attempts_exhausted" };
    retry.resumed("agent", state.items);
    expect(timers).toEqual([]);
  });

  it("keeps the message held for review when the saved history cannot say whether it arrived", async () => {
    const { retry, state, promoted, fire, flush } = harness();
    state.historyError = new Error("history unavailable");
    state.items[0]!.retry = { attempt: 1, nextAt: new Date(NOW - 1_000).toISOString() };
    retry.resumed("agent", state.items);
    await fire();
    await flush();
    expect(promoted).toEqual([]);
    expect(state.items[0]?.retry).toEqual({
      attempt: 1,
      needsReview: "acceptance_unclear",
    });
  });

  it("treats a saved refused start as not delivered after a restart", async () => {
    const { retry, state, withdrawn, promoted, fire, flush } = harness();
    state.history = [{ type: "user_message", text: "first", clientMessageId: "one" }];
    state.items[0]!.retry = {
      attempt: 1,
      nextAt: new Date(NOW - 1_000).toISOString(),
      refused: true,
    };
    retry.resumed("agent", state.items);
    await fire();
    await flush();
    expect(withdrawn).toEqual([]);
    expect(promoted).toEqual(["two"]);
  });

  it("records a timed-out start as waiting for review", async () => {
    const { retry, state, flush } = harness();
    const aborted = new Error("start timed out");
    aborted.name = "AbortError";
    retry.failed("agent", ["one"], aborted);
    await flush();
    expect(state.items[0]?.retry).toEqual({ attempt: 0, needsReview: "acceptance_unclear" });
  });
});
