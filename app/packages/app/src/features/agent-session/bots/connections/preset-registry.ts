import { useMemo } from "react";
import { useMcpRegistry } from "@/features/mcp/mcp-servers";
import { useSessionStore } from "@/stores/session-store";
import type { PresetRegistry, PresetRegistryState } from "./presets-section";

/**
 * The existing host registry, read and written through the same hook the Tools owner uses.
 * The Owner check is the host's own `daemon.manage` permission from the session, never a
 * value this feature supplies; the host enforces it again on every registry request.
 */
export function useBotsPresetRegistry(serverId: string): PresetRegistry {
  const canManage = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const registry = useMcpRegistry(serverId, { canManage });
  const { isConnected, supported, error, isLoading, servers, save, refresh } = registry;
  let state: PresetRegistryState = "ready";
  if (!isConnected) state = "offline";
  else if (!canManage) state = "denied";
  else if (!supported) state = "olderHost";
  else if (error) state = "error";
  else if (isLoading) state = "loading";
  return useMemo(() => ({ state, servers, save, refresh }), [state, servers, save, refresh]);
}
