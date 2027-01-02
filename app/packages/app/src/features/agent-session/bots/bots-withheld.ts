// A computer before 0.2.11 does not give Bots to a password login from another device. It says so
// with an explicit `botSync: false` to a session that manages it; a computer without Bots at all
// leaves the flag out.
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { getHostRuntimeStore, isHostRuntimeConnected, useHosts } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";

/** The online computers that withhold Bots from this device's password connection. */
export function useBotsWithheldHosts(): ReadonlySet<string> {
  const hosts = useHosts();
  const sessions = useSessionStore((state) => state.sessions);
  const subscribe = useCallback(
    (listener: () => void) => getHostRuntimeStore().subscribeAll(listener),
    [],
  );
  const read = () =>
    hosts
      .filter((host) => {
        const snapshot = getHostRuntimeStore().getSnapshot(host.serverId);
        if (!isHostRuntimeConnected(snapshot)) return false;
        const active = host.connections.find((entry) => entry.id === snapshot?.activeConnectionId);
        return active?.type === "directTcp" && !!(active.password || host.password);
      })
      .map((host) => host.serverId)
      .join("\n");
  const byPassword = useSyncExternalStore(subscribe, read, read);
  return useMemo(
    () =>
      new Set(
        byPassword.split("\n").filter((serverId) => {
          const info = sessions[serverId]?.serverInfo;
          return (
            info?.features?.botSync === false &&
            info.permissions?.includes("daemon.manage") === true
          );
        }),
      ),
    [byPassword, sessions],
  );
}
