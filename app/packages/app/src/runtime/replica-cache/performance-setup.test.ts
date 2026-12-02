import { afterEach, expect, it, vi } from "vitest";
import type { Page } from "@playwright/test";
import { beginReplicaCacheMeasurement } from "../../../e2e/support/helpers/replica-cache-perf";
import * as storage from "../../../e2e/support/helpers/replica-cache-storage";

const baseline = { serverId: "server", agentId: "agent", workspaceId: "workspace" };
const baselineValues = {
  "server:agent:agent": "{}",
  "server:workspace:workspace": "{}",
  "server:timeline:agent": "{}",
  "server:checkpoint:singleton": "{}",
  "server:project:project": "{}",
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function fixture(values: Record<string, string> = baselineValues) {
  let now = 0;
  const observer = {
    lastValues: { ...values },
    lastWriteAt: 0,
    pendingWrites: 0,
    failedWrites: 0,
    redundantWrites: 0,
    serializedChars: 25,
    storageDurationMs: 0,
    writes: 5,
  };
  const scope = { __replicaCacheWriteObserver: observer, __replicaCachePerf: { resetAt: -1 } };
  vi.stubGlobal("window", scope);
  vi.stubGlobal("performance", { now: () => now });
  let tick = (_time: number) => {};
  const page = {
    waitForFunction: vi.fn(
      async (
        predicate: (input: typeof baseline & { quietMs: number }) => boolean,
        input: typeof baseline & { quietMs: number },
        options: { timeout: number; polling: number },
      ) => {
        const deadline = now + options.timeout;
        while (now <= deadline) {
          tick(now);
          if (predicate(input)) return;
          now += options.polling;
        }
        throw new Error("Replica setup timed out");
      },
    ),
    evaluate: vi.fn(async (callback: () => unknown) => callback()),
  };
  return {
    page: page as unknown as Page,
    observer,
    scope,
    now: () => now,
    onTick: (callback: (time: number) => void) => {
      tick = callback;
    },
  };
}

it("waits a complete quiet window after the last setup write before resetting counters", async () => {
  const f = fixture();
  f.onTick((time) => {
    if (time === 1_400) {
      f.observer.lastWriteAt = time;
      f.observer.writes += 1;
    }
  });
  const reset = vi
    .spyOn(storage, "resetReplicaCacheStorageWriteObserver")
    .mockImplementation(async () => {
      expect(f.now()).toBe(2_900);
      expect(f.scope.__replicaCachePerf.resetAt).toBe(-1);
      expect(f.observer.writes).toBe(6);
      f.observer.writes = 0;
    });
  await beginReplicaCacheMeasurement(f.page, baseline);
  expect(reset).toHaveBeenCalledTimes(1);
  expect(f.scope.__replicaCachePerf.resetAt).toBe(2_900);
  expect(f.observer.writes).toBe(0);
});

it.each(Object.keys(baselineValues))(
  "times out without initialized baseline row %s",
  async (missing) => {
    const values: Record<string, string> = { ...baselineValues };
    delete values[missing];
    const f = fixture(values);
    const reset = vi.spyOn(storage, "resetReplicaCacheStorageWriteObserver");
    await expect(beginReplicaCacheMeasurement(f.page, baseline)).rejects.toThrow(
      "Replica setup timed out",
    );
    expect(reset).not.toHaveBeenCalled();
    expect(f.scope.__replicaCachePerf.resetAt).toBe(-1);
  },
);

it("does not consider an outstanding put quiescent", async () => {
  const f = fixture();
  f.observer.pendingWrites = 1;
  const reset = vi.spyOn(storage, "resetReplicaCacheStorageWriteObserver");
  await expect(beginReplicaCacheMeasurement(f.page, baseline)).rejects.toThrow(
    "Replica setup timed out",
  );
  expect(reset).not.toHaveBeenCalled();
});

it("waits a fresh observation window even when baseline writes are already old", async () => {
  const f = fixture();
  f.observer.lastWriteAt = -10_000;
  await storage.waitForReplicaCacheStorageQuiescence(f.page, baseline);
  expect(f.now()).toBe(1_500);
});

it("does not reset counters after a failed setup write", async () => {
  const f = fixture();
  f.observer.failedWrites = 1;
  const reset = vi.spyOn(storage, "resetReplicaCacheStorageWriteObserver");
  await expect(beginReplicaCacheMeasurement(f.page, baseline)).rejects.toThrow(
    "Replica setup timed out",
  );
  expect(reset).not.toHaveBeenCalled();
});

it("times out instead of resetting while setup keeps writing", async () => {
  const f = fixture();
  f.onTick((time) => {
    f.observer.lastWriteAt = time;
  });
  const reset = vi.spyOn(storage, "resetReplicaCacheStorageWriteObserver");
  await expect(beginReplicaCacheMeasurement(f.page, baseline)).rejects.toThrow(
    "Replica setup timed out",
  );
  expect(reset).not.toHaveBeenCalled();
});

it.each(["error", "success"])(
  "settles a put once when %s is followed by transaction abort",
  async (firstEvent) => {
    const scope: Record<string, unknown> = {};
    vi.stubGlobal("window", scope);
    class Store {
      name = "rows";
      transaction = Object.assign(new EventTarget(), { db: { name: "paseo-replica-row-store" } });
      request = new EventTarget();
      put(_value: unknown) {
        return this.request;
      }
    }
    vi.stubGlobal("IDBObjectStore", Store);
    const page = {
      addInitScript: async (initialize: (input: unknown) => void, input: unknown) =>
        initialize(input),
    };
    await storage.observeReplicaCacheStorageWrites(page as unknown as Page);
    const store = new Store();
    store.put({ serverId: "server", kind: "agent", id: "agent", payload: "{}" });
    const state = scope.__replicaCacheWriteObserver as {
      pendingWrites: number;
      failedWrites: number;
      writes: number;
    };
    expect(state.pendingWrites).toBe(1);
    store.request.dispatchEvent(new Event(firstEvent));
    store.transaction.dispatchEvent(new Event("abort"));
    expect(state.pendingWrites).toBe(0);
    expect(state.failedWrites).toBe(1);
    expect(state.writes).toBe(firstEvent === "success" ? 1 : 0);
  },
);
