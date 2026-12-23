import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import invariant from "tiny-invariant";
import { AgentStreamView } from "@/agent-stream/view";
import { useWorkspaceAttachmentsStore } from "@/attachments/workspace-attachments-store";
import {
  buildSentChatHistoryTabTarget,
  chatHistorySnapshotText,
  findSentChatHistorySnapshot,
  type ChatHistoryOpenRequest,
} from "@/chat-history/model";
import {
  applyChatHistoryPage,
  chatHistoryPageRequest,
  type ChatHistoryBoundary,
  type ChatHistoryTimeline,
} from "@/chat-history/timeline";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useIsCompactFormFactor } from "@/constants/layout";
import { openWorkspaceExplorerDirectory } from "@/file-explorer/workspace-tree";
import type { AgentScreenAgent } from "@/hooks/use-agent-screen-state-machine";
import { usePaneContext } from "@/panels/pane-context";
import { PaneSubtitle } from "@/panels/pane-subtitle";
import { useSessionStore } from "@/stores/session-store";
import { TIMELINE_FETCH_PAGE_SIZE } from "@/timeline/timeline-fetch-policy";
import type { TurnPresentation } from "@/timeline/turn-liveness";
import type { PendingPermission } from "@/types/shared";
import type { StreamItem } from "@/types/stream";
import { useOpenOutsideWorkspaceFolder } from "@/workspace/open-in-file-manager/outside-folder";
import { parseWorkspaceRef } from "@/workspace/ref";
import { chatHistorySnapshotIdentity } from "@/workspace-tabs/identity";
import type { ChatHistoryTabTarget } from "@/workspace-tabs/model";
import { useSourceAgentTitle } from "./panel-descriptor";

const EMPTY_PERMISSIONS = new Map<string, PendingPermission>();
const EMPTY_STREAM_ITEMS: StreamItem[] = [];
const IDLE_TURN: TurnPresentation = {
  isActive: false,
  isCancelling: false,
  startedAt: null,
  turnId: null,
};

type SourceView =
  | { kind: "loading" }
  | { kind: "timeline"; timeline: ChatHistoryTimeline }
  /** The source agent is gone, unreadable, or changed at the fork point. */
  | { kind: "unavailable" };

/** The saved snapshot: the sent message's attachment, or the composer draft's. */
function useChatHistorySnapshot(serverId: string, target: ChatHistoryTabTarget): string | null {
  const { snapshot } = target;
  const sent = useSessionStore((state) => {
    if (snapshot.kind !== "message") return null;
    const session = state.sessions[serverId];
    return (
      findSentChatHistorySnapshot(
        session?.agentStreamTail.get(snapshot.agentId) ?? EMPTY_STREAM_ITEMS,
        snapshot.messageId,
      ) ??
      findSentChatHistorySnapshot(
        session?.agentStreamHead.get(snapshot.agentId) ?? EMPTY_STREAM_ITEMS,
        snapshot.messageId,
      )
    );
  });
  const draft = useWorkspaceAttachmentsStore((state) => {
    if (snapshot.kind !== "draft") return null;
    for (const attachments of Object.values(state.attachmentsByScope)) {
      const match = attachments.find(
        (attachment) =>
          attachment.kind === "chat_history" && attachment.id === snapshot.attachmentId,
      );
      if (match?.kind === "chat_history") return match.attachment;
    }
    return null;
  });
  const attachment = sent ?? draft;
  return attachment ? chatHistorySnapshotText(attachment) : null;
}

function useSourceTimeline(input: {
  serverId: string;
  sourceAgentId: string | null;
  boundary: ChatHistoryBoundary | null;
  isActive: boolean;
}) {
  const { serverId, sourceAgentId, boundary, isActive } = input;
  const client = useSessionStore((state) => state.sessions[serverId]?.client ?? null);
  const [view, setView] = useState<SourceView>(
    sourceAgentId && boundary ? { kind: "loading" } : { kind: "unavailable" },
  );
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  // Responses that arrive after the client or pane changed are dropped.
  const generation = useRef(0);
  useEffect(() => {
    const current = ++generation.current;
    setIsLoadingOlder(false);
    return () => {
      generation.current = current + 1;
    };
  }, [client, isActive]);

  const loadPage = useCallback(
    (current: ChatHistoryTimeline | null): boolean => {
      if (!client || !sourceAgentId || !boundary || !isActive) return false;
      const request = chatHistoryPageRequest({
        boundary,
        current,
        limit: TIMELINE_FETCH_PAGE_SIZE,
      });
      if (!request) return false;
      const requestGeneration = generation.current;
      if (current) setIsLoadingOlder(true);
      void client
        .fetchAgentTimeline(sourceAgentId, request)
        .then((payload) => {
          if (generation.current !== requestGeneration) return undefined;
          const result = applyChatHistoryPage({ boundary, current, payload });
          setView(
            result.kind === "timeline"
              ? { kind: "timeline", timeline: result.timeline }
              : { kind: "unavailable" },
          );
          return undefined;
        })
        .catch(() => {
          // A deleted or unreadable source, or a host that cannot serve it, shows the snapshot.
          if (generation.current === requestGeneration && !current) {
            setView({ kind: "unavailable" });
          }
        })
        .finally(() => {
          if (generation.current === requestGeneration) setIsLoadingOlder(false);
        });
      return true;
    },
    [boundary, client, isActive, sourceAgentId],
  );

  const isLoading = view.kind === "loading";
  useEffect(() => {
    if (isLoading) loadPage(null);
  }, [isLoading, loadPage]);

  const timeline = view.kind === "timeline" ? view.timeline : null;
  const loadOlder = useCallback(
    () => (timeline && !isLoadingOlder ? loadPage(timeline) : false),
    [isLoadingOlder, loadPage, timeline],
  );
  return { view, isLoadingOlder, loadOlder };
}

function ChatHistorySnapshotView({ text, notice }: { text: string | null; notice: boolean }) {
  const { t } = useTranslation();
  if (text === null) {
    return (
      <View style={styles.unavailable} testID="chat-history-panel-unavailable">
        <Text style={styles.unavailableText}>{t("chatHistory.unavailable")}</Text>
      </View>
    );
  }
  return (
    <View style={styles.container} testID="chat-history-panel-snapshot">
      {notice ? <PaneSubtitle text={t("chatHistory.snapshot")} /> : null}
      <ScrollView contentContainerStyle={styles.snapshotContent}>
        <Text selectable style={styles.snapshotText}>
          {text}
        </Text>
      </ScrollView>
    </View>
  );
}

function ChatHistoryPanelContent({ target }: { target: ChatHistoryTabTarget }) {
  const { workspace: paneWorkspace, openFileInWorkspace, openTab } = usePaneContext();
  const { serverId, workspaceId } = paneWorkspace;
  const isActive = useRetainedPanelActive();
  const sourceAgentId = target.source?.agentId ?? null;
  const boundaryCursor = target.source?.boundaryCursor ?? null;
  const boundary = useMemo<ChatHistoryBoundary | null>(
    () => (boundaryCursor ? { epoch: boundaryCursor.epoch, seq: boundaryCursor.seq } : null),
    [boundaryCursor],
  );
  const { view, isLoadingOlder, loadOlder } = useSourceTimeline({
    serverId,
    sourceAgentId,
    boundary,
    isActive,
  });
  const snapshot = useChatHistorySnapshot(serverId, target);
  const sourceTitle = useSourceAgentTitle(serverId, sourceAgentId ?? undefined);
  const source = useSessionStore((state) => {
    if (!sourceAgentId) return null;
    const session = state.sessions[serverId];
    return session?.agents.get(sourceAgentId) ?? session?.agentDetails.get(sourceAgentId) ?? null;
  });
  // A synthetic stream id keeps whole-timeline features, such as find and jump to latest, from
  // reading the source agent past the fork point.
  const streamId = `chat-history:${chatHistorySnapshotIdentity(target)}`;
  const streamContext = useMemo<AgentScreenAgent>(
    () => ({
      serverId,
      id: streamId,
      provider: source?.provider,
      status: "idle",
      cwd: source?.cwd ?? "",
      workspaceId: source?.workspaceId ?? workspaceId,
      projectPlacement: source?.projectPlacement,
    }),
    [serverId, source, streamId, workspaceId],
  );
  const timeline = view.kind === "timeline" ? view.timeline : null;
  const sourceWorkspaceId = streamContext.workspaceId ?? null;
  const workspace = useMemo(
    () => parseWorkspaceRef({ serverId, workspaceId: sourceWorkspaceId }),
    [serverId, sourceWorkspaceId],
  );
  const isCompact = useIsCompactFormFactor();
  const openOutsideDirectory = useOpenOutsideWorkspaceFolder(serverId);
  const openWorkspaceDirectory = useCallback(
    (directoryPath: string) => {
      if (!workspace) return;
      openWorkspaceExplorerDirectory({
        workspace,
        directoryPath,
        isCompact,
        onOutsideDirectory: openOutsideDirectory,
      });
    },
    [isCompact, openOutsideDirectory, workspace],
  );
  const historyPagination = useMemo(
    () => ({
      hasOlder: timeline?.hasOlder === true,
      isLoadingOlder,
      progressKey: timeline?.cursor ? `${timeline.cursor.epoch}:${timeline.cursor.startSeq}` : null,
      onLoadOlder: loadOlder,
    }),
    [isLoadingOlder, loadOlder, timeline],
  );
  const openNestedChatHistory = useCallback(
    ({ messageKey, attachment }: ChatHistoryOpenRequest) => {
      if (!sourceAgentId) return;
      openTab(
        buildSentChatHistoryTabTarget({
          agentId: sourceAgentId,
          messageId: messageKey,
          attachment,
        }),
      );
    },
    [openTab, sourceAgentId],
  );

  if (view.kind === "unavailable") {
    return (
      <ChatHistorySnapshotView
        text={snapshot}
        notice={sourceAgentId !== null && boundary !== null}
      />
    );
  }
  return (
    <View style={styles.container} testID="chat-history-panel">
      {sourceTitle ? <PaneSubtitle text={sourceTitle} testID="chat-history-pane-subtitle" /> : null}
      <AgentStreamView
        agentId={streamId}
        serverId={serverId}
        context={streamContext}
        streamItems={timeline?.tail ?? EMPTY_STREAM_ITEMS}
        streamHead={timeline?.head ?? EMPTY_STREAM_ITEMS}
        turnPresentation={IDLE_TURN}
        pendingPermissions={EMPTY_PERMISSIONS}
        isAuthoritativeHistoryReady={timeline !== null}
        onOpenWorkspaceFile={openFileInWorkspace}
        onOpenWorkspaceDirectory={workspace ? openWorkspaceDirectory : undefined}
        onOpenChatHistory={openNestedChatHistory}
        readOnly
        historyPagination={historyPagination}
      />
    </View>
  );
}

export function ChatHistoryPanel() {
  const { target } = usePaneContext();
  invariant(target.kind === "chat_history", "ChatHistoryPanel requires a chat history target");
  // A new target starts from a fresh load rather than reusing another history's pages.
  return <ChatHistoryPanelContent key={chatHistorySnapshotIdentity(target)} target={target} />;
}

const styles = StyleSheet.create((theme) => ({
  container: { flex: 1, minHeight: 0 },
  unavailable: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  unavailableText: { color: theme.colors.foregroundMuted, textAlign: "center" },
  snapshotContent: { padding: theme.spacing[4] },
  snapshotText: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
