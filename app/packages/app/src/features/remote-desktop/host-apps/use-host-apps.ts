import { useCallback, useEffect, useRef, useState } from "react";
import type { HostApp } from "@getpaseo/protocol/host-apps";
import { useHostRuntimeClient } from "@/runtime/host-runtime";

interface HostAppsClient {
  listHostApps?: () => Promise<{ supported: boolean; reason?: string; apps: HostApp[] }>;
}

export type HostAppsLoadState =
  | { status: "loading" }
  | { status: "loaded"; supported: boolean; reason: string | null; apps: HostApp[] }
  | { status: "error" };

export interface HostAppsState {
  state: HostAppsLoadState;
  reload: () => Promise<void>;
}

/**
 * The selected host's installed-application catalog. The daemon caches one pass,
 * so opening the picker twice is cheap; a failure keeps the Retry meaningful.
 * Late responses cannot replace a newer request.
 */
export function useHostApps(serverId: string, enabled = true): HostAppsState {
  const client = useHostRuntimeClient(serverId) as HostAppsClient | null;
  const [snapshot, setSnapshot] = useState<{
    serverId: string;
    client: HostAppsClient | null;
    state: HostAppsLoadState;
  }>({ serverId, client, state: { status: "loading" } });
  const generationRef = useRef(0);
  const scopeRef = useRef({ serverId, client, enabled });
  if (
    scopeRef.current.serverId !== serverId ||
    scopeRef.current.client !== client ||
    scopeRef.current.enabled !== enabled
  ) {
    scopeRef.current = { serverId, client, enabled };
    generationRef.current += 1;
  }

  const reload = useCallback(async () => {
    if (!enabled) return;
    const generation = ++generationRef.current;
    const setState = (state: HostAppsLoadState) => setSnapshot({ serverId, client, state });
    setState({ status: "loading" });
    if (!client?.listHostApps) {
      setState({ status: "error" });
      return;
    }
    try {
      const result = await client.listHostApps();
      if (generationRef.current !== generation) return;
      setState({
        status: "loaded",
        supported: result.supported,
        reason: result.reason ?? null,
        apps: result.apps,
      });
    } catch {
      if (generationRef.current !== generation) return;
      setState({ status: "error" });
    }
  }, [client, enabled, serverId]);

  useEffect(() => {
    if (!enabled) {
      return () => {
        generationRef.current += 1;
      };
    }
    void reload();
    return () => {
      generationRef.current += 1;
    };
  }, [enabled, reload]);

  const state: HostAppsLoadState =
    enabled && snapshot.serverId === serverId && snapshot.client === client
      ? snapshot.state
      : { status: "loading" };
  return { state, reload };
}
