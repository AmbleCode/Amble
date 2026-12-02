import { useCallback, useEffect, useRef, useState } from "react";
import { getIsElectron, isNative } from "@/constants/platform";
import { discoverNearbyHosts } from "@/features/pairing/pair-device";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useMobileHostPickerStore } from "./mobile-host-picker-store";

/** Refresh saved computers without changing selection or enrolling discovered devices. */
export function useComputerRefresh(open: boolean, serverIds: string[]) {
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<"discovery" | "connection" | null>(null);
  const owner = useRef({ generation: 0, pending: false });
  useEffect(() => {
    const lifetime = owner.current;
    setRefreshing(false);
    setError(null);
    return () => {
      lifetime.generation++;
      lifetime.pending = false;
    };
  }, [open]);

  const refresh = useCallback(async () => {
    const lifetime = owner.current;
    if (!open || lifetime.pending) return;
    const operation = ++lifetime.generation;
    const current = () =>
      lifetime.generation === operation && useMobileHostPickerStore.getState().open;
    lifetime.pending = true;
    setRefreshing(true);
    setError(null);
    let discoveryFailed = false;
    try {
      if (isNative || getIsElectron()) {
        try {
          // Populate the shared route cache before retrying saved pairings.
          await discoverNearbyHosts({ force: true });
        } catch {
          discoveryFailed = true;
        }
      }
      if (!current()) return;
      const runtime = getHostRuntimeStore();
      const results = await Promise.allSettled(
        serverIds.map(async (serverId) => {
          await runtime.refreshConnection(serverId);
          const snapshot = runtime.getSnapshot(serverId);
          return !snapshot || snapshot.connectionStatus === "online";
        }),
      );
      if (!current()) return;
      const connectionFailed = results.some(
        (result) => result.status === "rejected" || !result.value,
      );
      if (connectionFailed) setError("connection");
      else if (discoveryFailed) setError("discovery");
    } catch {
      if (current()) setError("connection");
    } finally {
      if (current()) {
        lifetime.pending = false;
        setRefreshing(false);
      }
    }
  }, [open, serverIds]);

  return { refreshing, error, refresh };
}
