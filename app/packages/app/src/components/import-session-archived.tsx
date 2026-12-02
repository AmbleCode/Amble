import { useCallback } from "react";
import type { FetchAgentsEntry } from "@getpaseo/client/internal/daemon-client";
import {
  ArchivedChats,
  openArchivedChat,
  type ArchivedChatsClient,
} from "@/features/navigation/archived-chats";
import { useSessionStore } from "@/stores/session-store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";

/**
 * The Archived source of the import sheet: archived and hidden chats of this computer. Opening one
 * remembers its detail in the session store first, so the destination renders before a refetch.
 */
export function ImportSessionArchived({
  client,
  serverId,
  workspaceId,
  cwd,
  search,
  supportsSearch,
  onOpen,
  onClose,
}: {
  client: ArchivedChatsClient | null;
  serverId: string | null;
  workspaceId: string | null | undefined;
  cwd: string | null;
  search: string;
  supportsSearch: boolean;
  onOpen?: (agentId: string, workspaceId?: string) => void;
  onClose: () => void;
}) {
  const hiddenAgentIdsByWorkspace = useWorkspaceLayoutStore(
    (state) => state.hiddenAgentIdsByWorkspace,
  );
  const movedAgentIdsByWorkspace = useWorkspaceLayoutStore(
    (state) => state.movedAgentIdsByWorkspace,
  );
  const handleOpen = useCallback(
    (entry: FetchAgentsEntry) => {
      openArchivedChat(entry, serverId, {
        rememberDetail: (detail) => {
          if (!serverId) return;
          useSessionStore.getState().setAgentDetails(serverId, (previous) => {
            const next = new Map(previous);
            next.set(detail.id, detail);
            return next;
          });
        },
        navigate: (agentId, agentWorkspaceId) => {
          onClose();
          onOpen?.(agentId, agentWorkspaceId);
        },
      });
    },
    [onClose, onOpen, serverId],
  );
  return (
    <ArchivedChats
      key={serverId}
      client={client}
      serverId={serverId}
      workspaceId={workspaceId}
      cwd={cwd}
      search={search}
      supportsSearch={supportsSearch}
      hiddenAgentIdsByWorkspace={hiddenAgentIdsByWorkspace}
      movedAgentIdsByWorkspace={movedAgentIdsByWorkspace}
      onOpen={handleOpen}
    />
  );
}
