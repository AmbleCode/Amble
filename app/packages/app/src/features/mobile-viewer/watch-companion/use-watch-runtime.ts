import { useCallback, useEffect, useState } from "react";
import { getHostRuntimeStore } from "@/runtime/host-runtime";

export interface WatchLiveRuntimeView {
  status: "loading" | "ready" | "absent" | "unavailable";
  version: string | null;
  installedAt: string | null;
  error: string | null;
}

const initial: WatchLiveRuntimeView = {
  status: "loading",
  version: null,
  installedAt: null,
  error: null,
};

/** The optional host voice runtime for watch calls, read from the selected computer. */
export function useWatchLiveRuntime(serverId: string | null) {
  const [view, setView] = useState<WatchLiveRuntimeView>(initial);

  const refresh = useCallback(async () => {
    const client = serverId ? getHostRuntimeStore().getClient(serverId) : null;
    if (!client?.isConnected) {
      setView({ status: "unavailable", version: null, installedAt: null, error: null });
      return;
    }
    try {
      const response = await client.getWatchLiveRuntime();
      setView({
        status: response.status,
        version: response.version,
        installedAt: response.installedAt,
        error: response.error,
      });
    } catch {
      setView({ status: "unavailable", version: null, installedAt: null, error: null });
    }
  }, [serverId]);

  useEffect(() => {
    setView(initial);
    void refresh();
  }, [refresh]);

  const install = useCallback(async () => {
    const client = serverId ? getHostRuntimeStore().getClient(serverId) : null;
    if (!client?.isConnected) return false;
    const response = await client.installWatchLiveRuntime();
    setView({
      status: response.status,
      version: response.version,
      installedAt: response.installedAt,
      error: response.error,
    });
    return response.error === null;
  }, [serverId]);

  const remove = useCallback(async () => {
    const client = serverId ? getHostRuntimeStore().getClient(serverId) : null;
    if (!client?.isConnected) return false;
    const response = await client.removeWatchLiveRuntime();
    setView({
      status: response.status,
      version: response.version,
      installedAt: response.installedAt,
      error: response.error,
    });
    return response.error === null;
  }, [serverId]);

  return { view, refresh, install, remove };
}
