import type { HostRuntimeSnapshot } from "@/runtime/host-runtime";
import { isHostAccessEnded } from "@/runtime/host-access-ended";
import { recordConnectedRoutesFromSnapshot } from "@/features/host-presence/connection-check/previous-routes";
import type { HostProfile } from "@/types/host-connection";
import type { NetworkReport } from "./network-source";

/** A shorter trip away (a notification, the app switcher) keeps the normal backoff. */
export const BACKGROUND_RETRY_AFTER_MS = 30_000;
/** One network switch reports several times; they are retried once. */
export const NETWORK_SETTLE_MS = 1_000;
export const ROUTE_CHECK_TICK_MS = 15_000;
export const ROUTE_REFRESH_UNREACHABLE_MS = 60_000;
export const ROUTE_REFRESH_INTERVAL_MS = 10 * 60_000;
export const ROUTE_REFRESH_MAX_INTERVAL_MS = 60 * 60_000;

export interface ConnectionRecoveryStore {
  getHosts(): HostProfile[];
  getSnapshot(
    serverId: string,
  ):
    | (Pick<HostRuntimeSnapshot, "connectionStatus" | "lastError" | "authFailureReason"> &
        Partial<Pick<HostRuntimeSnapshot, "activeConnectionId" | "probeByConnectionId">>)
    | null;
  ensureConnected(serverId: string, options?: { verify?: boolean }): void;
  repairConnection(serverId: string): Promise<void>;
}

export interface ConnectionRecoveryDeps {
  appState: {
    currentState: string | null;
    addEventListener(type: "change", listener: (state: string) => void): { remove(): void };
  };
  watchNetwork(listener: (report: NetworkReport) => void): () => void;
  /** Nearby results from the previous network must not be reused. */
  forgetDiscovery(): void;
  /** Adopt a moved account relay route; true when the saved route changed. */
  refreshAccountRoute(host: HostProfile): Promise<boolean>;
  now?: () => number;
}

interface Outage {
  since: number;
  attempts: number;
  nextAt: number;
  running: boolean;
}

/**
 * Keeps saved computers retrying without a person pressing Repair. It only asks the
 * runtime to try sooner and refreshes a route address. It never enrolls, replaces a
 * credential or clears a rejection: those stay with the person.
 */
export function bindConnectionRecovery(
  store: ConnectionRecoveryStore,
  deps: ConnectionRecoveryDeps,
): () => void {
  const now = deps.now ?? Date.now;
  const outages = new Map<string, Outage>();
  let visible = deps.appState.currentState === "active";
  let hiddenAt: number | null = visible ? null : now();
  let network: NetworkReport | null = null;
  let networkChanged = false;
  let settle: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  const retryAll = () => {
    networkChanged = false;
    deps.forgetDiscovery();
    for (const { serverId } of store.getHosts()) {
      const snapshot = store.getSnapshot(serverId);
      // A healthy socket is only checked; anything else tries every saved route now. A
      // computer whose refusal still shows is skipped. Probing and reconnecting clear
      // that error, so it is then retried like any outage and the host answers again.
      if (snapshot?.connectionStatus === "online") {
        recordConnectedRoutesFromSnapshot(serverId, {
          connectionStatus: snapshot.connectionStatus,
          activeConnectionId: snapshot.activeConnectionId ?? null,
          probeByConnectionId: snapshot.probeByConnectionId ?? new Map(),
        });
        store.ensureConnected(serverId, { verify: true });
      } else if (!snapshot || !isHostAccessEnded(snapshot))
        void store.repairConnection(serverId).catch(() => undefined);
    }
  };

  const refresh = (host: HostProfile, outage: Outage) => {
    outage.running = true;
    outage.nextAt =
      now() +
      Math.min(ROUTE_REFRESH_INTERVAL_MS * 2 ** outage.attempts, ROUTE_REFRESH_MAX_INTERVAL_MS);
    outage.attempts += 1;
    void deps
      .refreshAccountRoute(host)
      .then((changed) => (changed && !disposed ? store.repairConnection(host.serverId) : undefined))
      // The account or the secure store may be unavailable; the next window retries.
      .catch(() => undefined)
      .finally(() => {
        outage.running = false;
      });
  };

  const checkRoutes = () => {
    if (!visible) return;
    for (const host of store.getHosts()) {
      if (!host.accountPaired) continue;
      const snapshot = store.getSnapshot(host.serverId);
      if (!snapshot) continue;
      if (snapshot.connectionStatus === "online") {
        recordConnectedRoutesFromSnapshot(host.serverId, {
          connectionStatus: snapshot.connectionStatus,
          activeConnectionId: snapshot.activeConnectionId ?? null,
          probeByConnectionId: snapshot.probeByConnectionId ?? new Map(),
        });
        outages.delete(host.serverId);
        continue;
      }
      let outage = outages.get(host.serverId);
      if (!outage) {
        outage = { since: now(), attempts: 0, nextAt: 0, running: false };
        outages.set(host.serverId, outage);
      }
      // A refusal that still shows: a different address is not the problem.
      if (isHostAccessEnded(snapshot)) continue;
      if (outage.running || now() < outage.nextAt) continue;
      if (now() - outage.since >= ROUTE_REFRESH_UNREACHABLE_MS) refresh(host, outage);
    }
  };

  const appSubscription = deps.appState.addEventListener("change", (state) => {
    const next = state === "active";
    if (next === visible) return;
    visible = next;
    if (!visible) {
      hiddenAt = now();
      clearTimeout(settle);
      return;
    }
    const away = hiddenAt === null ? 0 : now() - hiddenAt;
    hiddenAt = null;
    // Time spent in the background is not time the computer was unreachable.
    for (const outage of outages.values()) outage.since = now();
    if (networkChanged || away >= BACKGROUND_RETRY_AFTER_MS) retryAll();
  });

  const unwatch = deps.watchNetwork((report) => {
    const previous = network;
    network = report;
    if (!previous || !report.connected) return;
    if (previous.connected && previous.key === report.key) return;
    networkChanged = true;
    clearTimeout(settle);
    if (visible) settle = setTimeout(retryAll, NETWORK_SETTLE_MS);
  });

  const tick = setInterval(checkRoutes, ROUTE_CHECK_TICK_MS);

  return () => {
    disposed = true;
    clearInterval(tick);
    clearTimeout(settle);
    appSubscription.remove();
    unwatch();
  };
}
