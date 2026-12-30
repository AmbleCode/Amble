import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useShallow } from "zustand/shallow";
import type { FetchAgentsEntry } from "@getpaseo/client/internal/daemon-client";
import {
  ArchivedChats,
  openArchivedChat,
  type ArchivedChatsClient,
} from "@/features/navigation/archived-chats";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { agentComposer } from "@/composer/agent-composer";
import {
  TranscriptSearchPanel,
  type FoundChat,
  type TranscriptHost,
} from "@/features/conversations/transcript-search";
import {
  getHostRuntimeStore,
  useHostRuntimeConnectionStatuses,
  useHosts,
} from "@/runtime/host-runtime";
import { unarchiveAgent } from "@/hooks/use-unarchive-agent";
import { useSessionStore, type Agent } from "@/stores/session-store";
import { navigateToAgent } from "@/utils/navigate-to-agent";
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
  excerptTargetAgentId,
}: {
  client: ArchivedChatsClient | null;
  serverId: string | null;
  workspaceId: string | null | undefined;
  cwd: string | null;
  search: string;
  supportsSearch: boolean;
  onOpen?: (agentId: string, workspaceId?: string) => void;
  onClose: () => void;
  /** The chat open beside the sheet; search excerpts go into its message box. */
  excerptTargetAgentId?: string | null;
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
        rememberDetail: (detail) => serverId && storeDetail(serverId, detail),
        navigate: (agentId, agentWorkspaceId) => {
          onClose();
          onOpen?.(agentId, agentWorkspaceId);
        },
      });
    },
    [onClose, onOpen, serverId],
  );
  const { t } = useTranslation();
  const [view, setView] = useState<"chats" | "messages">("chats");
  const views = useMemo(
    () => [
      { value: "chats" as const, label: t("transcriptSearch.viewChats") },
      {
        value: "messages" as const,
        label: t("transcriptSearch.viewMessages"),
        testID: "history-view-messages",
      },
    ],
    [t],
  );
  const transcriptHosts = useTranscriptHosts();
  const attach = useCallback(
    (excerpt: string) => {
      if (serverId && excerptTargetAgentId)
        agentComposer(serverId, excerptTargetAgentId).insertText(`\n${excerpt}`);
    },
    [excerptTargetAgentId, serverId],
  );
  const openFound = useCallback(
    async (chat: FoundChat) => {
      const entry = await getHostRuntimeStore().getClient(chat.serverId)?.fetchAgent(chat.agentId);
      if (!entry?.project) throw new Error("The chat could not be read");
      openArchivedChat({ agent: entry.agent, project: entry.project }, chat.serverId, {
        rememberDetail: (detail) => storeDetail(chat.serverId, detail),
        navigate: (agentId, agentWorkspaceId) => {
          onClose();
          if (chat.serverId === serverId) onOpen?.(agentId, agentWorkspaceId);
          else navigateToAgent({ serverId: chat.serverId, agentId, pin: true });
        },
      });
    },
    [onClose, onOpen, serverId],
  );
  const restoreFound = useCallback(
    (chat: FoundChat) => unarchiveAgent({ serverId: chat.serverId, agentId: chat.agentId }),
    [],
  );
  const chats = (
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
  // Without a computer that can search messages, or a search field, this view is as it was.
  if (!supportsSearch || !transcriptHosts.some((host) => host.supported)) return chats;
  return (
    <View style={styles.container}>
      <SegmentedControl options={views} value={view} onValueChange={setView} style={styles.views} />
      {view === "chats" ? (
        chats
      ) : (
        <TranscriptSearchPanel
          hosts={transcriptHosts}
          search={search}
          onOpen={openFound}
          onRestore={restoreFound}
          {...(serverId && excerptTargetAgentId ? { onAttach: attach } : {})}
        />
      )}
    </View>
  );
}

function useTranscriptHosts(): TranscriptHost[] {
  const daemons = useHosts();
  const serverIds = useMemo(() => daemons.map((daemon) => daemon.serverId), [daemons]);
  const statuses = useHostRuntimeConnectionStatuses(serverIds);
  const supported = useSessionStore(
    useShallow((state) =>
      serverIds.filter((id) => state.sessions[id]?.serverInfo?.features?.transcriptSearch === true),
    ),
  );
  return useMemo(
    () =>
      daemons.map((daemon) => {
        const online = statuses.get(daemon.serverId) === "online";
        const client = online ? getHostRuntimeStore().getClient(daemon.serverId) : null;
        return {
          serverId: daemon.serverId,
          name: daemon.label,
          client: client ?? null,
          supported: supported.includes(daemon.serverId),
        };
      }),
    [daemons, statuses, supported],
  );
}

function storeDetail(serverId: string, detail: Agent) {
  useSessionStore.getState().setAgentDetails(serverId, (previous) => {
    const next = new Map(previous);
    next.set(detail.id, detail);
    return next;
  });
}

const styles = StyleSheet.create((theme) => ({
  container: { gap: theme.spacing[2] },
  views: { alignSelf: "center" },
}));
