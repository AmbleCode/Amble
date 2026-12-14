import { useEffect } from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import {
  getAccountBridge,
  subscribeAccountSession,
} from "@/features/account-billing/account/session/index";
import { isWeb } from "@/constants/platform";
import { approvalArrivalGuard } from "@/features/safety/approval-arrival";
import { getHostRuntimeStore, type HostRuntimeSnapshot } from "@/runtime/host-runtime";
import { useSessionStore, type SessionState } from "@/stores/session-store";
import type { HostProfile } from "@/types/host-connection";
import { getIsAppActivelyVisible } from "@/utils/app-visibility";
import {
  getPendingInputModel,
  pendingInputIdentity,
  reconcilePendingInputModels,
  retirePendingInputModels,
} from "./model";
import { createPendingDraftPersistence, pendingDraftHash } from "./drafts/persistence";

let shared: ReturnType<typeof createPendingDraftPersistence> | null = null;
let consumers = 0;
let draining: Promise<void> | null = null;
let observedHosts: Set<string> | null = null;
// Public pairing identity only; credentials never enter persisted draft data.
const knownScopes = new Map<string, string>();

function sourceIdentity(
  host: HostProfile | undefined,
  account: string | null,
  client: DaemonClient | null,
  session: SessionState | undefined,
  snapshot: HostRuntimeSnapshot | null,
  currentDirectory: boolean,
  loaded: boolean,
): readonly unknown[] {
  return [
    host,
    loaded,
    account,
    client?.isConnected,
    session?.client,
    session?.clientGeneration,
    session?.serverInfo,
    session?.hasHydratedAgents,
    session?.pendingPermissions,
    snapshot?.client,
    snapshot?.clientGeneration,
    snapshot?.connectionEpoch,
    snapshot?.connectionStatus,
    currentDirectory,
  ];
}

function isCurrentClient(
  client: DaemonClient | null,
  session: SessionState,
  snapshot: HostRuntimeSnapshot | null,
): client is DaemonClient {
  if (!client?.isConnected || !snapshot) return false;
  return (
    session.client === client &&
    snapshot.client === client &&
    snapshot.connectionStatus === "online" &&
    snapshot.clientGeneration === session.clientGeneration
  );
}

function pairingScope(
  account: string,
  host: HostProfile,
  handshake: NonNullable<ReturnType<DaemonClient["getLastServerInfoMessage"]>>,
): string {
  const keys = host.connections
    .filter((connection) => connection.type === "relay")
    .map((connection) => connection.daemonPublicKeyB64)
    .sort();
  return pendingDraftHash(
    JSON.stringify([
      account,
      host.createdAt,
      keys,
      handshake.authenticatedLanOffer?.daemonPublicKeyB64 ?? null,
      handshake.studioLocalPreview?.daemonPublicKeyB64 ?? null,
      handshake.permissions ?? null,
    ]),
  );
}

/**
 * Records when the app first learns of each request, drawn or not, so a card opened later on
 * purpose is live at once.
 */
function useNoteArrivals(serverId: string): void {
  useEffect(() => {
    let seen: SessionState["pendingPermissions"] | undefined;
    const note = () => {
      const pending = useSessionStore.getState().sessions[serverId]?.pendingPermissions;
      if (pending === seen) return;
      seen = pending;
      for (const permission of pending?.values() ?? [])
        approvalArrivalGuard.noteKnown(pendingInputIdentity(serverId, permission));
    };
    note();
    return useSessionStore.subscribe(note);
  }, [serverId]);
}

/** Session lifetime, independent of which conversation/card is visible. */
export function PendingInputDraftLifetime({
  serverId,
  client,
}: {
  serverId: string;
  client: DaemonClient | null;
}) {
  useNoteArrivals(serverId);
  useEffect(() => {
    if (!shared) {
      observedHosts = null;
      const predecessor = draining;
      const locks = isWeb && typeof navigator !== "undefined" ? (navigator.locks ?? null) : null;
      shared = createPendingDraftPersistence(
        {
          getItem: async (key) => {
            await predecessor;
            return AsyncStorage.getItem(key);
          },
          setItem: async (key, value) => {
            await predecessor;
            await AsyncStorage.setItem(key, value);
          },
          removeItem: async (key) => {
            await predecessor;
            await AsyncStorage.removeItem(key);
          },
        },
        Date.now,
        locks
          ? {
              request: async (name, callback) => {
                // The old writer may still need this lock for its next admitted
                // checkpoint. Never hold it while waiting for that writer to drain.
                await predecessor;
                await locks.request(name, callback);
              },
            }
          : null,
      );
    }
    const persistence = shared;
    consumers++;
    const runtime = getHostRuntimeStore();
    let stopped = false;
    let account: string | null = null;
    let accountRead = 0;
    let accountPending = false;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let retryAttempt = 0;
    let retrySource: readonly unknown[] = [];
    let previous: readonly unknown[] = [];
    function cancelRetry(): void {
      if (retry !== null) clearTimeout(retry);
      retry = null;
    }
    function scheduleRetry(): void {
      if (stopped || account !== null || accountPending || retry !== null) return;
      if (
        !client?.isConnected ||
        runtime.getSnapshot(serverId)?.connectionStatus !== "online" ||
        !getIsAppActivelyVisible()
      )
        return;
      retry = setTimeout(
        () => {
          retry = null;
          if (
            !getIsAppActivelyVisible() ||
            !client.isConnected ||
            runtime.getSnapshot(serverId)?.connectionStatus !== "online"
          )
            return;
          retryAttempt = Math.min(retryAttempt + 1, 5);
          void readAccount();
        },
        Math.min(30_000, 1_000 * 2 ** retryAttempt),
      );
    }
    function resumeLookup(): void {
      if (account !== null || accountPending) return;
      cancelRetry();
      retryAttempt = 0;
      scheduleRetry();
    }
    function reconcile(): void {
      if (stopped) return;
      const host = runtime.getHosts().find((entry) => entry.serverId === serverId);
      const session = useSessionStore.getState().sessions[serverId];
      const snapshot = runtime.getSnapshot(serverId);
      const currentDirectory = runtime.hasCurrentAgentSnapshot(serverId);
      // Stream tokens notify this store too. Compare references/source numbers
      // before hashing pairing scope or serializing canonical request contents.
      const next = sourceIdentity(
        host,
        account,
        client,
        session,
        snapshot,
        currentDirectory,
        runtime.isHostRegistryLoaded(),
      );
      if (next.every((value, index) => value === previous[index])) return;
      previous = next;
      if (!host && runtime.isHostRegistryLoaded()) {
        persistence.pause(serverId);
        return;
      }
      if (
        !host ||
        !session ||
        account === null ||
        !currentDirectory ||
        !session.hasHydratedAgents ||
        !session.serverInfo ||
        !isCurrentClient(client, session, snapshot)
      ) {
        persistence.pause(serverId);
        return;
      }
      const handshake = client.getLastServerInfoMessage();
      if (handshake?.serverId !== serverId) {
        persistence.pause(serverId);
        return;
      }
      const scope = pairingScope(account, host, handshake);
      if (knownScopes.has(serverId) && knownScopes.get(serverId) !== scope) {
        persistence.retireHost(serverId);
        retirePendingInputModels(serverId);
      }
      knownScopes.set(serverId, scope);
      reconcilePendingInputModels(serverId, session.pendingPermissions);
      const bindings = [...session.pendingPermissions.values()].map((permission) => ({
        serverId,
        scope,
        permission,
        model: getPendingInputModel(serverId, permission),
      }));
      persistence.reconcile(serverId, scope, bindings);
    }
    async function readAccount(): Promise<void> {
      const revision = ++accountRead;
      cancelRetry();
      accountPending = true;
      account = null;
      persistence.pause(serverId);
      try {
        const bridge = getAccountBridge();
        const status = await bridge?.request({ action: "status" });
        if (stopped || revision !== accountRead) return;
        if (!bridge || status?.phase === "signed-out" || status?.phase === "unconfigured")
          account = "local";
        else if (status?.phase === "connected" && status.userId) account = status.userId;
        reconcile();
      } catch {
        /* No trustworthy scope: retain memory without restoring disk data. */
      } finally {
        if (!stopped && revision === accountRead) {
          accountPending = false;
          if (account !== null) retryAttempt = 0;
          else scheduleRetry();
        }
      }
    }
    const stopSession = useSessionStore.subscribe(reconcile);
    const stopRuntime = runtime.subscribe(serverId, () => {
      const snapshot = runtime.getSnapshot(serverId);
      const source = [
        snapshot?.client,
        snapshot?.clientGeneration,
        snapshot?.connectionEpoch,
        snapshot?.connectionStatus,
      ];
      if (!source.every((value, index) => value === retrySource[index])) {
        retrySource = source;
        resumeLookup();
      }
      reconcile();
    });
    function observeHosts(): void {
      if (runtime.isHostRegistryLoaded()) {
        const hosts = new Set(runtime.getHosts().map((host) => host.serverId));
        for (const host of observedHosts ?? []) {
          if (hosts.has(host)) continue;
          persistence.retireHost(host);
          retirePendingInputModels(host);
          knownScopes.delete(host);
        }
        // Initial local absence cannot retire another renderer's paired host,
        // and registry readiness alone does not prove storage was readable.
        observedHosts = hosts;
      }
    }
    function hostsChanged(): void {
      observeHosts();
      reconcile();
    }
    const stopHosts = runtime.subscribeHostList(hostsChanged);
    const stopForeground = isWeb ? null : AppState.addEventListener("change", resumeLookup);
    if (isWeb && typeof window !== "undefined") window.addEventListener("focus", resumeLookup);
    if (isWeb && typeof document !== "undefined")
      document.addEventListener("visibilitychange", resumeLookup);
    const stopAccount = subscribeAccountSession((reason) => {
      retryAttempt = 0;
      if (reason === "retirement") {
        persistence.clear();
        retirePendingInputModels();
        knownScopes.clear();
      }
      previous = [];
      void readAccount();
    });
    hostsChanged();
    void readAccount();
    return () => {
      observeHosts();
      stopped = true;
      accountRead++;
      cancelRetry();
      stopSession();
      stopRuntime();
      stopHosts();
      stopAccount();
      stopForeground?.remove();
      if (isWeb && typeof window !== "undefined") window.removeEventListener("focus", resumeLookup);
      if (isWeb && typeof document !== "undefined")
        document.removeEventListener("visibilitychange", resumeLookup);
      consumers--;
      if (consumers === 0) {
        draining = persistence.dispose();
        shared = null;
      }
    };
  }, [serverId, client]);
  return null;
}
