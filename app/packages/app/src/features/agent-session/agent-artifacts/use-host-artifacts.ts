import { useCallback, useEffect } from "react";
import { create } from "zustand";
import type { ChatArtifact } from "@getpaseo/protocol/chat-artifacts";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";

export interface HostArtifactList {
  artifacts: readonly ChatArtifact[];
  cwd: string | null;
}

/** One copy of each chat's host list, shared by its pill and its sheet. */
const useHostArtifactStore = create<{ lists: Record<string, HostArtifactList> }>(() => ({
  lists: {},
}));

const keep = (key: string, list: HostArtifactList) =>
  useHostArtifactStore.setState((state) => ({ lists: { ...state.lists, [key]: list } }));

export interface HostArtifacts {
  /** False on hosts that keep no record; the loaded conversation is the list there. */
  supported: boolean;
  list: HostArtifactList | null;
  /** Absent without write access to the host. */
  remove?: (artifactId: string) => Promise<boolean>;
}

/**
 * The chat's saved artifact list. It is read again when the chat's status changes (a turn
 * started or ended), on reconnect and each time a surface mounts.
 */
export function useHostArtifacts(serverId: string, agentId: string): HostArtifacts {
  const supported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.chatArtifacts === true,
  );
  const canWrite = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("workspace.write") !== false,
  );
  const client = useSessionStore((state) => state.sessions[serverId]?.client ?? null);
  const status = useSessionStore((state) => state.sessions[serverId]?.agents.get(agentId)?.status);
  const connected = useHostRuntimeIsConnected(serverId);
  const key = `${serverId}\n${agentId}`;
  const list = useHostArtifactStore((state) => state.lists[key] ?? null);

  useEffect(() => {
    if (!supported || !client || !connected) return;
    let current = true;
    void client
      .listChatArtifacts(agentId)
      .then((response) => {
        if (current && !response.error) keep(key, response);
        return undefined;
      })
      // The last list stays; the next status change or reconnect asks again.
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [supported, client, connected, agentId, key, status]);

  const remove = useCallback(
    async (artifactId: string) => {
      if (!client) return false;
      try {
        const response = await client.deleteChatArtifacts(agentId, artifactId);
        if (response.error) return false;
        keep(key, response);
        return true;
      } catch {
        return false;
      }
    },
    [client, agentId, key],
  );

  return {
    supported,
    list: supported ? list : null,
    ...(supported && canWrite && connected ? { remove } : {}),
  };
}
