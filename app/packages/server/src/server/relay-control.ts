// What an owner sees and changes about the relay while the host runs. Ported from getpaseo/paseo
// (Apache-2.0, github.com/getpaseo/paseo, packages/server/src/server/relay-control.ts, pull
// request 15199). Modified by Amble Contributors: the Web access gate still has the last word on
// whether the relay runs.
import { DEFAULT_RELAY_ENDPOINT } from "@getpaseo/protocol/relay-endpoints";
import type { DaemonRelaySetRequest, DaemonRelayStatus } from "@getpaseo/protocol/messages";
import type { DaemonConfigStore } from "./daemon-config-store.js";
import type { RelayRuntime } from "./relay-runtime.js";
import type { RelayLocks } from "./relay-settings.js";

export interface RelayControlResult {
  confirmationRequired: boolean;
  disconnectedSessionCount: number;
  relay: DaemonRelayStatus;
}

export interface RelayCaller {
  /** Whether the caller's own connection comes through the relay. */
  usesRelay: boolean;
}

export interface RelayControl {
  /** Null before the relay has been set up. */
  status(caller: RelayCaller): DaemonRelayStatus | null;
  set(
    request: Omit<DaemonRelaySetRequest, "type" | "requestId">,
    caller: RelayCaller,
  ): Promise<RelayControlResult>;
}

export function createRelayControl(options: {
  store: Pick<DaemonConfigStore, "get" | "updateRelay">;
  runtime: () => RelayRuntime | null;
  locks: RelayLocks;
  webAccessEnabled: () => boolean;
}): RelayControl {
  const { store, locks } = options;
  const lockFields = {
    ...(locks.enabled && { lockedBy: "launch" as const, lockedBySource: locks.enabled }),
    ...(locks.endpoint && {
      endpointLockedBy: "launch" as const,
      endpointLockedBySource: locks.endpoint,
    }),
    ...(locks.publicEndpoint && {
      publicEndpointLockedBy: "launch" as const,
      publicEndpointLockedBySource: locks.publicEndpoint,
    }),
  };

  function status(caller: RelayCaller): DaemonRelayStatus | null {
    const runtime = options.runtime();
    if (!runtime) return null;
    const config = runtime.getConfig();
    const relay = store.get().relay;
    const { state, lastError, connectedClientCount } = runtime.status();
    return {
      ...config,
      requireProtectedSecurity: relay?.requireProtectedSecurity !== false,
      isDefaultEndpoint: config.endpoint === DEFAULT_RELAY_ENDPOINT,
      state,
      lastError,
      ...lockFields,
      ...(relay?.enabled === true && !options.webAccessEnabled()
        ? { blockedByWebAccess: true }
        : {}),
      // A caller on a relay the host is already leaving is not counted, and has nothing to lose.
      disconnectsCurrentConnection: caller.usesRelay && connectedClientCount > 0,
      connectedClientCount,
    };
  }

  return {
    status,
    async set({ confirmed, ...change }, caller) {
      const runtime = options.runtime();
      if (!runtime) throw new Error("Relay controls are not ready yet");
      let disconnectedSessionCount = 0;
      const applied = await store.updateRelay(change, (next) => {
        const current = runtime.getConfig();
        const interrupts = runtime.interruptsClients({
          enabled: next.enabled && options.webAccessEnabled(),
          endpoint: next.endpoint ?? current.endpoint,
          publicEndpoint: next.publicEndpoint ?? current.publicEndpoint,
          useTls: next.useTls ?? current.useTls,
          publicUseTls: next.publicUseTls ?? current.publicUseTls,
        });
        if (!interrupts) return true;
        const { connectedClientCount } = runtime.status();
        if (connectedClientCount > 0 && confirmed !== true) return false;
        disconnectedSessionCount = connectedClientCount;
        return true;
      });
      const relay = status(caller);
      if (!relay) throw new Error("Relay controls are not ready yet");
      return { confirmationRequired: !applied, disconnectedSessionCount, relay };
    },
  };
}
