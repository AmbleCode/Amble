import { useMemo } from "react";
import { useShallow } from "zustand/shallow";
import type { HostPlatform } from "@getpaseo/protocol/host-directory";
import type { DaemonServerInfo } from "@/stores/session-store";
import { useSessionStore } from "@/stores/session-store";

export interface HostPlatformSessionState {
  sessions: Record<
    string,
    | {
        serverInfo: DaemonServerInfo | null;
      }
    | undefined
  >;
}

/**
 * The platform the connected daemon last reported. The session store is fed from the live
 * `server_info` push, so it answers before the persisted host profile is backfilled.
 */
export function selectHostPlatform(
  state: HostPlatformSessionState,
  serverId: string,
): HostPlatform | null {
  return state.sessions[serverId]?.serverInfo?.platform ?? null;
}

export function useHostPlatformMap(
  serverIds: readonly string[],
): ReadonlyMap<string, HostPlatform | null> {
  const platforms = useSessionStore(
    useShallow((state) => serverIds.map((serverId) => selectHostPlatform(state, serverId))),
  );

  return useMemo(
    () =>
      new Map(serverIds.map((serverId, index) => [serverId, platforms[index] ?? null] as const)),
    [platforms, serverIds],
  );
}
