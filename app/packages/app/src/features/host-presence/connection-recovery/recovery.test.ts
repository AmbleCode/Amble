import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { HostProfile } from "@/types/host-connection";
import type { NetworkReport } from "./network-source";
import {
  BACKGROUND_RETRY_AFTER_MS,
  NETWORK_SETTLE_MS,
  ROUTE_REFRESH_INTERVAL_MS,
  ROUTE_REFRESH_UNREACHABLE_MS,
  bindConnectionRecovery,
} from "./recovery";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

interface Snapshot {
  connectionStatus: "online" | "offline" | "connecting" | "error";
  lastError: string | null;
  authFailureReason: "password_required" | "incorrect_password" | null;
}

// The runtime keeps a last error only in the "error" state.
const offline: Snapshot = {
  connectionStatus: "offline",
  lastError: null,
  authFailureReason: null,
};
const connecting: Snapshot = { ...offline, connectionStatus: "connecting" };
const failed = (lastError: string): Snapshot => ({
  ...offline,
  connectionStatus: "error",
  lastError,
});
const online: Snapshot = { connectionStatus: "online", lastError: null, authFailureReason: null };
const wifi: NetworkReport = { connected: true, key: "wifi|192.168.1.5" };
const cellular: NetworkReport = { connected: true, key: "cellular|10.0.0.9" };

function fixture(
  options: { hosts?: Array<{ serverId: string; accountPaired?: boolean }>; state?: string } = {},
) {
  const hosts = (options.hosts ?? [{ serverId: "host", accountPaired: true }]) as HostProfile[];
  const snapshots = new Map<string, Snapshot>(hosts.map((host) => [host.serverId, offline]));
  const store = {
    getHosts: () => hosts,
    getSnapshot: (serverId: string) => snapshots.get(serverId) ?? null,
    ensureConnected: vi.fn(),
    repairConnection: vi.fn(async () => {}),
  };
  let appListener: ((state: string) => void) | undefined;
  let networkListener: ((report: NetworkReport) => void) | undefined;
  const removeApp = vi.fn(),
    unwatch = vi.fn();
  const forgetDiscovery = vi.fn();
  const refreshAccountRoute = vi.fn(async () => false);
  const dispose = bindConnectionRecovery(store, {
    appState: {
      currentState: options.state ?? "active",
      addEventListener: (_type, listener) => {
        appListener = listener;
        return { remove: removeApp };
      },
    },
    watchNetwork: (listener) => {
      networkListener = listener;
      return unwatch;
    },
    forgetDiscovery,
    refreshAccountRoute,
  });
  return {
    store,
    snapshots,
    forgetDiscovery,
    refreshAccountRoute,
    dispose,
    removeApp,
    unwatch,
    app: (state: string) => appListener!(state),
    network: (report: NetworkReport) => networkListener!(report),
  };
}

test("a network change forgets old discovery results and retries every saved route once", async () => {
  const f = fixture({ hosts: [{ serverId: "away" }, { serverId: "here" }] });
  f.snapshots.set("here", online);
  f.network(wifi);
  await vi.advanceTimersByTimeAsync(NETWORK_SETTLE_MS);
  expect(f.store.repairConnection).not.toHaveBeenCalled();

  f.network({ connected: false, key: "none|" });
  f.network(cellular);
  f.network({ connected: true, key: "cellular|10.0.0.10" });
  await vi.advanceTimersByTimeAsync(NETWORK_SETTLE_MS);

  expect(f.forgetDiscovery).toHaveBeenCalledOnce();
  expect(f.store.repairConnection.mock.calls).toEqual([["away"]]);
  // The healthy computer is checked, never torn down.
  expect(f.store.ensureConnected.mock.calls).toEqual([["here", { verify: true }]]);
  f.dispose();
});

test("regaining the same network retries, and a repeated report does not", async () => {
  const f = fixture();
  f.network(wifi);
  f.network(wifi);
  await vi.advanceTimersByTimeAsync(NETWORK_SETTLE_MS);
  expect(f.store.repairConnection).not.toHaveBeenCalled();
  f.network({ connected: false, key: wifi.key });
  f.network(wifi);
  await vi.advanceTimersByTimeAsync(NETWORK_SETTLE_MS);
  expect(f.store.repairConnection).toHaveBeenCalledOnce();
  f.dispose();
});

test("a network change while hidden waits for the foreground", async () => {
  const f = fixture();
  f.network(wifi);
  f.app("background");
  f.network(cellular);
  await vi.advanceTimersByTimeAsync(NETWORK_SETTLE_MS);
  expect(f.store.repairConnection).not.toHaveBeenCalled();
  f.app("active");
  expect(f.store.repairConnection).toHaveBeenCalledOnce();
  f.dispose();
});

test("only a long absence retries on the foreground", async () => {
  const f = fixture();
  f.app("inactive");
  await vi.advanceTimersByTimeAsync(BACKGROUND_RETRY_AFTER_MS - 1);
  f.app("active");
  expect(f.store.repairConnection).not.toHaveBeenCalled();
  f.app("background");
  await vi.advanceTimersByTimeAsync(BACKGROUND_RETRY_AFTER_MS);
  f.app("active");
  expect(f.store.repairConnection).toHaveBeenCalledOnce();
  expect(f.forgetDiscovery).toHaveBeenCalledOnce();
  f.dispose();
});

test("refreshes the account route only after a minute, then backs off", async () => {
  const f = fixture();
  await vi.advanceTimersByTimeAsync(ROUTE_REFRESH_UNREACHABLE_MS - 1);
  expect(f.refreshAccountRoute).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(30_000);
  expect(f.refreshAccountRoute).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(ROUTE_REFRESH_INTERVAL_MS - 60_000);
  expect(f.refreshAccountRoute).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(90_000);
  expect(f.refreshAccountRoute).toHaveBeenCalledTimes(2);
  // The third attempt waits twice as long.
  await vi.advanceTimersByTimeAsync(ROUTE_REFRESH_INTERVAL_MS + 60_000);
  expect(f.refreshAccountRoute).toHaveBeenCalledTimes(2);
  expect(f.store.repairConnection).not.toHaveBeenCalled();
  f.dispose();
});

test("a changed route is tried at once", async () => {
  const f = fixture();
  f.refreshAccountRoute.mockResolvedValue(true);
  await vi.advanceTimersByTimeAsync(ROUTE_REFRESH_UNREACHABLE_MS + 30_000);
  expect(f.store.repairConnection.mock.calls).toEqual([["host"]]);
  f.dispose();
});

test("manual pairings and online computers never read the account", async () => {
  const f = fixture({ hosts: [{ serverId: "manual" }, { serverId: "up", accountPaired: true }] });
  f.snapshots.set("up", online);
  await vi.advanceTimersByTimeAsync(ROUTE_REFRESH_INTERVAL_MS);
  expect(f.refreshAccountRoute).not.toHaveBeenCalled();
  f.dispose();
});

test.each([
  failed("OWNER_ADMISSION_DENIED"),
  failed("OWNER_ACCESS_REVOKED"),
  failed("OWNER_CREDENTIAL_DENIED"),
  { ...failed("Incorrect password"), authFailureReason: "incorrect_password" as const },
])("a showing refusal never reads the account directory: %j", async (refused) => {
  const f = fixture();
  f.snapshots.set("host", refused);
  await vi.advanceTimersByTimeAsync(ROUTE_REFRESH_INTERVAL_MS * 2);
  expect(f.refreshAccountRoute).not.toHaveBeenCalled();
  f.dispose();
});

test("background time does not count as unreachable, and a hidden app reads nothing", async () => {
  const f = fixture();
  await vi.advanceTimersByTimeAsync(30_000);
  f.app("background");
  await vi.advanceTimersByTimeAsync(ROUTE_REFRESH_INTERVAL_MS);
  expect(f.refreshAccountRoute).not.toHaveBeenCalled();
  f.app("active");
  await vi.advanceTimersByTimeAsync(ROUTE_REFRESH_UNREACHABLE_MS - 15_000);
  expect(f.refreshAccountRoute).not.toHaveBeenCalled();
  f.dispose();
});

test("disposal stops the timers and both listeners", async () => {
  const f = fixture();
  f.network(wifi);
  f.network(cellular);
  f.dispose();
  await vi.advanceTimersByTimeAsync(ROUTE_REFRESH_INTERVAL_MS);
  expect(f.store.repairConnection).not.toHaveBeenCalled();
  expect(f.refreshAccountRoute).not.toHaveBeenCalled();
  expect(f.removeApp).toHaveBeenCalledOnce();
  expect(f.unwatch).toHaveBeenCalledOnce();
});

test("a network change or long absence skips a computer whose refusal still shows", async () => {
  const f = fixture({ hosts: [{ serverId: "revoked" }, { serverId: "away" }] });
  f.snapshots.set("revoked", failed("OWNER_ACCESS_REVOKED"));
  f.snapshots.set("away", failed("PREVIEW_TRANSPORT_DISCONNECTED"));
  f.network(wifi);
  f.network(cellular);
  await vi.advanceTimersByTimeAsync(NETWORK_SETTLE_MS);
  expect(f.store.repairConnection.mock.calls).toEqual([["away"]]);

  f.app("background");
  await vi.advanceTimersByTimeAsync(BACKGROUND_RETRY_AFTER_MS);
  f.app("active");
  expect(f.store.repairConnection.mock.calls).toEqual([["away"], ["away"]]);
  expect(f.store.ensureConnected).not.toHaveBeenCalled();
  f.dispose();
});

// A refusal seen only by a probe leaves "offline", and a reconnect shows "connecting";
// neither keeps the error, so the retry cannot tell either from an outage.
test.each([offline, connecting])(
  "a refusal the runtime no longer shows is retried like an outage: %j",
  async (snapshot) => {
    const f = fixture();
    f.snapshots.set("host", snapshot);
    f.network(wifi);
    f.network(cellular);
    await vi.advanceTimersByTimeAsync(NETWORK_SETTLE_MS);
    expect(f.store.repairConnection.mock.calls).toEqual([["host"]]);
    f.dispose();
  },
);
