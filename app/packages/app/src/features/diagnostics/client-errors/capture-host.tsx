import { useEffect, useRef, useSyncExternalStore } from "react";
import { recordDeviceError } from "@/features/diagnostics/error-history/record";
import type { ErrorTransport } from "@/features/diagnostics/error-history/types";
import { getHostRuntimeStore, useHosts } from "@/runtime/host-runtime";
import { hostDisplayName } from "@/types/host-connection";
import { buildConnectionErrorEntry } from "./report";
import { captureClientError } from "./store";

/**
 * Watches host runtime snapshots and records each new connection failure once.
 * Rendered once at the app root; owns no listeners beyond the store subscription
 * that the snapshot hook already holds.
 */
export function ClientErrorCaptureHost() {
  const hosts = useHosts();
  const store = getHostRuntimeStore();
  const version = useSyncExternalStore(
    (onStoreChange) => store.subscribeAll(onStoreChange),
    () => store.getVersion(),
    () => store.getVersion(),
  );
  const lastCapturedRef = useRef(new Map<string, string>());

  useEffect(() => {
    void version;
    for (const host of hosts) {
      const snapshot = store.getSnapshot(host.serverId);
      if (!snapshot) continue;
      if (snapshot.connectionStatus === "error" && snapshot.lastError) {
        const entry = buildConnectionErrorEntry({
          serverId: host.serverId,
          lastError: snapshot.lastError,
        });
        if (!entry) continue;
        const key = `${entry.code}:${entry.message}`;
        if (lastCapturedRef.current.get(host.serverId) === key) continue;
        lastCapturedRef.current.set(host.serverId, key);
        captureClientError({
          source: "connection",
          code: entry.code,
          message: entry.message,
          hostServerId: host.serverId,
        });
        recordDeviceError({
          code: entry.code ?? "CONNECTION_FAILED",
          deviceKind: "host",
          deviceId: `host:${host.serverId}`,
          deviceLabel: hostDisplayName(host),
          transport: connectionTransport(snapshot.activeConnection?.type),
          context: { serverId: host.serverId, hostLabel: hostDisplayName(host) },
        });
      } else if (snapshot.connectionStatus !== "connecting") {
        lastCapturedRef.current.delete(host.serverId);
      }
    }
  }, [hosts, store, version]);

  return null;
}

function connectionTransport(type: string | undefined): ErrorTransport {
  switch (type) {
    case "directTcp":
      return "direct";
    case "directSocket":
      return "socket";
    case "directPipe":
      return "local";
    case "relay":
      return "relay";
    default:
      return "unknown";
  }
}
