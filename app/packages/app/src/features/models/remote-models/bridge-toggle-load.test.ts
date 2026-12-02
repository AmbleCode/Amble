// Measures the remote-model bridge's work for one provider/permission toggle on a host
// reached over a slow relay. Both hosts lend to each other so the toggled host is at once
// the bridge's target and another bridge's source. Counts are asserted, not wall-clock.
import { afterEach, describe, expect, it, vi } from "vitest";
import { mountRemoteModelBridge } from "./bridge";

const LATENCY_MS = 1_500;

interface Counts {
  getSelections: number;
  register: number;
  aborted: number;
}

function createHost(id: string, lends: string, counts: Counts) {
  const listeners = new Set<(message: { payload: { status: string } }) => void>();
  const statusListeners = new Set<(state: { status: string }) => void>();
  const later = <T>(value: T) =>
    new Promise<T>((resolve) => setTimeout(() => resolve(value), LATENCY_MS));
  const client = {
    id,
    getConnectionState: () => ({ status: "connected" }),
    subscribeConnectionStatus: (fn: (state: { status: string }) => void) => {
      statusListeners.add(fn);
      return () => statusListeners.delete(fn);
    },
    on: (_type: string, handler: (message: { payload: { status: string } }) => void) => {
      listeners.add(handler);
      return () => listeners.delete(handler);
    },
    remoteModels: {
      getSelections: vi.fn(() => {
        counts.getSelections += 1;
        return later({
          selections: [{ sourceServerId: lends, provider: "opencode", model: "deepseek" }],
          sourceProviders: ["opencode"],
        });
      }),
      register: vi.fn((_input: unknown, options: { signal: AbortSignal }) => {
        counts.register += 1;
        options.signal.addEventListener("abort", () => (counts.aborted += 1));
        return {
          ready: later({ subscriptionId: "sub" }),
          subscribe: () => () => {},
        };
      }),
      complete: vi.fn(),
      reply: vi.fn(),
    },
  };
  return {
    client,
    emit(status: string) {
      for (const handler of listeners) handler({ payload: { status } });
    },
  };
}

async function measure(toggles: number, intervalMs: number) {
  vi.useFakeTimers();
  const counts: Counts = { getSelections: 0, register: 0, aborted: 0 };
  const a = createHost("a", "b", counts);
  const b = createHost("b", "a", counts);
  const hosts: Record<string, typeof a> = { a, b };
  const storeListeners = new Set<() => void>();
  let getClientCalls = 0;
  const mount = (target: typeof a) =>
    mountRemoteModelBridge({
      serverId: target.client.id,
      client: target.client as never,
      supported: () => true,
      canHostRoutes: () => true,
      getClient: (id) => {
        getClientCalls += 1;
        return hosts[id]?.client as never;
      },
      subscribe: (listener) => {
        storeListeners.add(listener);
        return () => storeListeners.delete(listener);
      },
    });
  const disposers = [mount(a), mount(b)];
  await vi.advanceTimersByTimeAsync(LATENCY_MS * 4);
  const settled = { ...counts };
  counts.getSelections = counts.register = counts.aborted = 0;
  for (let i = 0; i < toggles; i += 1) {
    // The host announces a config change and (Amble) a full server_info after it.
    a.emit("daemon_config_changed");
    a.emit("server_info");
    await vi.advanceTimersByTimeAsync(intervalMs);
  }
  await vi.advanceTimersByTimeAsync(LATENCY_MS * 6);
  const result = { ...counts, liveRoutes: counts.register - counts.aborted };
  // Store churn: streaming output writes the session store continuously.
  getClientCalls = 0;
  for (let i = 0; i < 1_000; i += 1) for (const listener of storeListeners) listener();
  const storeWrites = { getClientPerThousandWrites: getClientCalls };
  for (const dispose of disposers) dispose();
  vi.useRealTimers();
  return { settled, ...result, ...storeWrites };
}

describe("remote-model bridge under a toggle", () => {
  afterEach(() => vi.useRealTimers());

  it("does not tear down unchanged routes for a config change that leaves them admitted", async () => {
    const single = await measure(1, 5_000);
    const series = await measure(10, 500);
    if (process.env.TOGGLE_LOAD_OUT) {
      (await import("node:fs")).writeFileSync(
        process.env.TOGGLE_LOAD_OUT,
        JSON.stringify({ single, series }, null, 1),
      );
    }
    // Nothing about the lent models changed, so no route should be re-registered.
    expect(single.register).toBe(0);
    expect(series.register).toBe(0);
    // Reads of the saved selections stay a small constant, not a multiple per event.
    expect(series.getSelections).toBeLessThanOrEqual(10 * 4);
    // At most the two original routes are alive.
    expect(series.liveRoutes).toBeLessThanOrEqual(0);
  }, 60_000);
});
