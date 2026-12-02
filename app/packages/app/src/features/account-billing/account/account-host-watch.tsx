import { useEffect, useRef } from "react";
import { HostDirectoryStatusSchema } from "@getpaseo/protocol/host-directory";
import type { AccountBridge } from "@/desktop/host";
import { useToast } from "@/contexts/toast-api-context";
import { useHosts } from "@/runtime/host-runtime";
import { useLocalDaemonServerIdState } from "@/hooks/use-is-local-daemon";
import { sendOsNotification } from "@/utils/os-notifications";
import { hostIdentityKey } from "./discovery-model";
import { planAccountHostJoins } from "./host-join";
import {
  useAccountHostAnnouncementStore,
  useAccountHostAnnouncementsHydrated,
} from "./host-join-announcements";
import { useAccountHostPairingStore } from "./host-pairing-selection";
import { pairAccountHostOffer } from "./pair-account-host";
import { getAccountBridge } from "./runtime";
import {
  DISCOVERY_BASELINE_INTERVAL_MS,
  DISCOVERY_NORMAL_INTERVAL_MS,
  startDiscoveryPolling,
} from "./discovery-polling";
import { createDiscoveryPollEnvironment } from "./discovery-poll-environment";
import { getAccountPairingGeneration } from "./pairing-lifecycle";
import { subscribeAccountSession } from "./session-events";

export { DISCOVERY_NORMAL_INTERVAL_MS as ACCOUNT_HOST_WATCH_INTERVAL_MS } from "./discovery-polling";

/** Acting on a join (announcing or pairing): keep the original discovery cadence. */
const WATCH_ACTIVE_INTERVAL_MS = DISCOVERY_NORMAL_INTERVAL_MS;
/** A computer is selected for pairing but has not appeared yet. */
const WATCH_WAITING_INTERVAL_MS = 60_000;
/** Nothing pending: the slow foreground baseline. Hidden clients stop entirely. */
const WATCH_IDLE_INTERVAL_MS = DISCOVERY_BASELINE_INTERVAL_MS;
/**
 * Fast polls in a row before the watch settles to the waiting pace. A join that keeps
 * announcing or a pairing that keeps failing must not hold it at five seconds forever.
 */
const WATCH_FAST_BURST = 5;

/**
 * The next steady-state wait. Acting joins get a bounded fast burst; a selected
 * computer that has not appeared yet is checked every minute; otherwise the
 * one-minute foreground baseline applies. Hidden clients are stopped by the poller.
 */
function nextWatchInterval(acting: boolean, fastStreak: number, waiting: boolean): number {
  if (acting) {
    if (fastStreak < WATCH_FAST_BURST) return WATCH_ACTIVE_INTERVAL_MS;
    return WATCH_WAITING_INTERVAL_MS;
  }
  return waiting ? WATCH_WAITING_INTERVAL_MS : WATCH_IDLE_INTERVAL_MS;
}

/**
 * App-wide pairing watch. While signed in it reads the account directory, tells
 * the user about each new computer once, and pairs exactly the computers selected
 * in Settings > Account. It is the single admission owner: the settings card only
 * records the selection, so the same rule holds with Settings closed.
 *
 * The account bearer is fetched per admission. Electron ignores it and uses Main's
 * own session; native and browser present the live bearer to the host.
 */
export function AccountHostWatch({ bridge = getAccountBridge() }: { bridge?: AccountBridge }) {
  const hosts = useHosts();
  const toast = useToast();
  const localDaemon = useLocalDaemonServerIdState();
  const announcementsHydrated = useAccountHostAnnouncementsHydrated();
  const hostsRef = useRef(hosts);
  hostsRef.current = hosts;
  const localServerIdRef = useRef<string | null>(null);
  localServerIdRef.current = localDaemon.status === "resolved" ? localDaemon.serverId : null;
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const admitted = useRef(new Set<string>());
  const activeAccount = useRef<string | null>(null);
  const pairingGeneration = useRef(getAccountPairingGeneration());
  const intervalMs = useRef(WATCH_ACTIVE_INTERVAL_MS);
  const fastStreak = useRef(0);
  // Self discovery is only knowable once the local daemon resolves. Waiting avoids
  // announcing or pairing this computer to itself during the first poll.
  const localHostKnown = localDaemon.status !== "loading";

  useEffect(() => {
    const directory = bridge?.directory;
    // Wait for the persisted announcement memory, or the first poll after a
    // restart would re-announce a computer the user already saw. Also wait for the
    // local host identity so this device can be excluded from discovery.
    if (!bridge || !directory || !announcementsHydrated || !localHostKnown) return;
    let current = true;
    let inFlight = false;
    const read = async () => {
      if (inFlight || !current) return;
      // The next timer is armed as this read starts, so it uses the pace the previous read chose.
      // A read that fails or returns early without choosing one falls back to the waiting pace
      // in the `finally` below, rather than leaving the fast pace in place for good.
      let decided = false;
      if (pairingGeneration.current !== getAccountPairingGeneration()) {
        pairingGeneration.current = getAccountPairingGeneration();
        admitted.current.clear();
      }
      inFlight = true;
      try {
        // Refresh, not status: the desktop reader serves status from its cache, which
        // only refreshes while Settings is open. The watcher must look for new
        // computers on its own or a host that joins while Settings is closed is never
        // seen. The reader coalesces and rate-limits repeated refreshes.
        const status = HostDirectoryStatusSchema.parse(await directory({ action: "refresh" }));
        if (!current) return;
        // A request begun under another account must not announce its hosts or
        // use that account's saved selection after sign-out or account switch.
        const liveAccount = await bridge.request({ action: "status" });
        if (!current || liveAccount.userId !== status.userId) return;
        if (activeAccount.current !== status.userId) {
          activeAccount.current = status.userId;
          admitted.current.clear();
        }
        if (status.userId === null) {
          intervalMs.current = WATCH_IDLE_INTERVAL_MS;
          decided = true;
          return;
        }
        const localServerId = localServerIdRef.current;
        const selectedServerIds = new Set(
          useAccountHostPairingStore.getState().selectedByAccount[status.userId] ?? [],
        );
        const plan = planAccountHostJoins({
          entries: status.entries,
          saved: hostsRef.current,
          selectedServerIds,
          announcedKeys: new Set(
            useAccountHostAnnouncementStore.getState().announcedByAccount[status.userId] ?? [],
          ),
          admittedServerIds: admitted.current,
          excludeServerIds: localServerId ? new Set([localServerId]) : undefined,
          now: Date.now(),
        });
        for (const row of plan.announce) {
          // Persist before notifying: a crash between the two must not repeat the
          // notice on the next start.
          useAccountHostAnnouncementStore
            .getState()
            .announce(status.userId, hostIdentityKey(row.entry));
          const name = row.displayName;
          toastRef.current.show(
            `${name} signed in to your account. Select it in Settings > Account to pair.`,
            { variant: "info", testID: "account-host-joined" },
          );
          void sendOsNotification({
            title: "New computer on your Amble account",
            body: `${name} signed in. Select it in Settings > Account to pair.`,
          });
        }
        // Nothing to find means nothing to poll for: the watcher only exists to notice a new
        // computer and to pair the ones selected in Settings. Poll fast only while it is acting
        // or a selected computer has not appeared yet; otherwise check rarely. Focus and
        // visibility still read at once, and the Settings picker has its own fast poller.
        const savedServerIds = new Set(hostsRef.current.map((host) => host.serverId));
        const waiting = [...selectedServerIds].some(
          (serverId) => !savedServerIds.has(serverId) && !admitted.current.has(serverId),
        );
        const acting = plan.announce.length > 0 || plan.admit.length > 0;
        fastStreak.current = acting ? fastStreak.current + 1 : 0;
        intervalMs.current = nextWatchInterval(acting, fastStreak.current, waiting);
        decided = true;
        for (const row of plan.admit) {
          const serverId = row.entry.offer.serverId;
          const admissionGeneration = getAccountPairingGeneration();
          admitted.current.add(serverId);
          void pairAccountHostOffer(row.entry.offer).catch(() => {
            // Offline or refused: drop the marker so the next poll retries.
            if (admissionGeneration === getAccountPairingGeneration())
              admitted.current.delete(serverId);
          });
        }
      } catch {
        // A failed background read must not surface; the next tick retries.
      } finally {
        inFlight = false;
        if (!decided) intervalMs.current = WATCH_WAITING_INTERVAL_MS;
      }
    };
    const stopPolling = startDiscoveryPolling(() => void read(), createDiscoveryPollEnvironment(), {
      intervalMs: () => intervalMs.current,
    });
    // Account discovery and retirement are session events, not a reason to wait
    // for the baseline. The read is fenced by the same account checks above.
    const stopSession = subscribeAccountSession(() => {
      fastStreak.current = 0;
      intervalMs.current = WATCH_ACTIVE_INTERVAL_MS;
      void read();
    });
    return () => {
      current = false;
      stopPolling();
      stopSession();
    };
  }, [bridge, announcementsHydrated, localHostKnown]);

  return null;
}
