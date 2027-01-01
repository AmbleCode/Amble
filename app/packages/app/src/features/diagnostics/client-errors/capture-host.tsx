import { useEffect, useRef, useSyncExternalStore } from "react";
import { getHostRuntimeStore, useHosts } from "@/runtime/host-runtime";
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
      } else if (snapshot.connectionStatus !== "connecting") {
        lastCapturedRef.current.delete(host.serverId);
      }
    }
  }, [hosts, store, version]);

  return null;
}
