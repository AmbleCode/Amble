// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { hideProductCodes } from "@getpaseo/protocol/visible-text";
import { ChatFind, ChatFindExpansion } from "@/agent-stream/chat-find";
import { NudgeMute } from "@/agent-stream/nudge-mute";
import { ConversationMcpToolRow } from "@/features/mcp/conversation-mcp-apps";
import {
  ChatMessageActions,
  SentMessageReactions,
} from "@/features/agent-session/message-reactions";
import React, {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import {
  FailedReplyCard,
  readFailedReply,
  retryLineDetail,
} from "@/features/agent-session/failed-reply";
import { chatHistoryMessageKey, type ChatHistoryOpenRequest } from "@/chat-history/model";
import { View, Text, Pressable, Platform, type StyleProp, type ViewStyle } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useIsCompactFormFactor } from "@/constants/layout";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import {
  AssistantMessage,
  SpeakMessage,
  UserMessage,
  Notification,
  ToolCall,
  TodoListCard,
  CompactionMarker,
  ProviderSwitchMarker,
  MessageOuterSpacingProvider,
  type InlinePathTarget,
} from "@/components/message";
import { getStreamItemMessageId, type StreamItem } from "@/types/stream";
import type { PendingMessageSubmission } from "@/composer/submission/model";
import type { TurnPresentation } from "@/timeline/turn-liveness";
import type { PendingPermission } from "@/types/shared";
import type { AgentCapabilityFlags } from "@getpaseo/protocol/agent-types";
import type { AgentScreenAgent } from "@/hooks/use-agent-screen-state-machine";
import { useNotificationSenderDetail } from "@/features/agent-session/bots/sender-name";
import { useSessionStore } from "@/stores/session-store";
import { useRevealedText } from "@/hooks/use-revealed-text";
import { buildAbsoluteExplorerPath } from "@/utils/explorer-paths";
import type { WorkspaceRef } from "@/workspace/ref";
import { useLoadOlderAgentHistory } from "@/hooks/use-load-older-agent-history";
import { resolveContentMaxWidth, useSettings } from "@/hooks/use-settings";
import type { ToastApi } from "@/components/toast-host";
import { isPromptInActiveSegment } from "@/components/rewind/use-rewind-capabilities";
import { returnToTimelineTail } from "./timeline-tail-navigation";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { PermissionRequestCard } from "@/features/navigation/pending-input";
import {
  ToolCallExpansionContext,
  useAgentToolCallExpansion,
  useExpandedToolCallGroups,
} from "@/tool-calls/expansion-context";
import {
  UserMessageExpansionContext,
  useAgentUserMessageExpansion,
} from "@/components/user-message/expansion-context";
import { ToolCallSheetProvider } from "@/components/tool-call-sheet";
import { createStreamPresentation } from "./presentation";
import { drawsCardWhenAlone } from "@/tool-calls/call-cards";
import { isGroupableToolCall } from "@/tool-calls/detail-level/grouping";
import {
  TOOL_CALL_RUN_DETAIL_MAX_HEIGHT,
  ToolCallRunRow,
} from "@/tool-calls/detail-level/overview/view";
import { IndentRail } from "@/components/indent-rail";
import type { LiveTurnInfo } from "./turn-collapse/model";
import { TurnSummaryLine } from "./turn-collapse/summary-line";
import { type AgentStreamRenderModel, buildAgentStreamRenderModel } from "./model";
import { resolveStreamRenderStrategy } from "./strategy-resolver";
import { type StreamSegmentRenderers, type StreamViewportHandle } from "./strategy";
import { renderStreamRow, type RenderStreamItem } from "./stream-row";
import { type NearBottom, useIsNearBottom, useNearBottom } from "./near-bottom";
import { ChatOutlineRail } from "@/agent-stream/chat-outline/rail";
import { useChatOutline } from "@/agent-stream/chat-outline/use-chat-outline";
import { CHAT_COLUMN_RAIL_DATASET, useChatOutlineRail } from "@/chat-rail";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { planTimelineTailFetch } from "@/timeline/timeline-sync-plan";
import {
  CompletedTurnFooterRow,
  TurnFooter,
  TURN_FOOTER_BOTTOM_SPACING,
  type AssistantTurnForkHandler,
  type AssistantTurnSideChatHandler,
  type InFlightTurnForkHandler,
  type InFlightTurnSideChatHandler,
  type SendToMainChatHandler,
  type TurnContentStrategy,
} from "./turn-footer";
import { resolveBottomOverlayTailInset } from "./bottom-overlay-inset";
import { layoutStream, type StreamLayoutItem } from "./layout";
import {
  type BottomAnchorLocalRequest,
  type BottomAnchorRouteRequest,
} from "./bottom-anchor-controller";
import { createAssistantImageOccurrenceKey } from "@/assistant-image/acquisition-cache";
import { MarkdownOccurrenceContext } from "@/components/markdown/occurrence-context";
import { AssistantSelectionCopySurface } from "@/assistant-selection-copy/surface";
import { BotsTimelineToolRow } from "@/features/agent-session/bots/timeline/index";
import {
  ScheduledTurnMark,
  ScheduleToolRow,
} from "@/features/events-and-schedules/schedules-ux/index";
import { BotsConversationPersona } from "@/features/agent-session/bots/persona/index";
import { registerAgentMessageScroller } from "@/features/agent-session/bots";
import { AssistantFileLinkResolverProvider, createInlinePathOpener } from "@/assistant-file-links";
import { useOpenOutsideWorkspaceFolder } from "@/workspace/open-in-file-manager/outside-folder";
import {
  createWorkspaceFileTabTarget,
  type WorkspaceFileLocation,
  type OpenFileDisposition,
  type WorkspaceFileOpenRequest,
} from "@/workspace/file-open";
import { navigateToWorkspace } from "@/stores/navigation-active-workspace-store";
import { useStableEvent } from "@/hooks/use-stable-event";
import { useForkAgent, type ForkAgentBoundary } from "@/hooks/use-fork-agent";
import { useForkAllowed, useForkMove } from "@/hooks/fork-chat-destination";
import {
  readSideChatSourceAgentId,
  SideChatSelectionSurface,
  useOpenSideChat,
  useSendToMainChat,
} from "@/features/conversations/side-chat";
import { getIsElectron, isWeb } from "@/constants/platform";
import { openUrlInBrowserTab } from "@/desktop/browser/open-url-in-browser-tab";
import { useLocalWebPreviewLinks } from "@/features/app-development/app-preview/links";
import { recordRenderProfileReasons } from "@/utils/render-profiler";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useStreamHistoryWindow } from "./use-stream-history-window";
import { deriveTurnActivity } from "./turn-activity";
import { PluginMarkdownSurface } from "@/plugins/markdown-surface";
import { PluginTimelineItemView, useInstalledTimelineTransform } from "@/plugins/timeline";
import { PluginChatFooterItems, useInsidePluginChatFooter } from "@/plugins/chat-footer-items";
import { useInstalledPlugins } from "@/plugins/registry";

function renderLiveAuxiliaryNode(input: {
  pendingPermissions: ReactNode;
  turnFooter: ReactNode;
  bottomOverlayInset: number;
}): ReactNode {
  if (!input.pendingPermissions && !input.turnFooter && input.bottomOverlayInset === 0) {
    return null;
  }
  return (
    <>
      {input.turnFooter}
      {input.pendingPermissions ? (
        <View style={stylesheet.contentWrapper}>
          <View style={stylesheet.listHeaderContent}>{input.pendingPermissions}</View>
        </View>
      ) : null}
      {input.bottomOverlayInset > 0 ? (
        <BottomOverlayInset height={input.bottomOverlayInset} />
      ) : null}
    </>
  );
}

function BottomOverlayInset({ height }: { height: number }) {
  const style = useMemo(() => ({ height }), [height]);
  return <View style={style} />;
}

function renderPendingPermissionsNode(input: {
  serverId: string;
  pendingPermissions: PendingPermission[];
  client: DaemonClient | null;
}): ReactNode {
  if (input.pendingPermissions.length === 0) {
    return null;
  }
  return (
    <View style={stylesheet.permissionsContainer}>
      {input.pendingPermissions.map((permission, index) => (
        <PermissionRequestCard
          key={permission.key}
          serverId={input.serverId}
          permission={permission}
          client={input.client}
          place={{
            list: `chat:${input.serverId}:${permission.agentId}`,
            index,
            count: input.pendingPermissions.length,
          }}
        />
      ))}
    </View>
  );
}

/**
 * Where a row sits in an opened turn: its summary line's row, a row inside the turn, or the
 * turn's last row. The rail runs through the gaps between them so the turn reads as one block.
 */
type TurnIndent = "none" | "openedHost" | "nested" | "lastNested";

function renderStreamItemWithTurnFooter(input: {
  content: ReactNode;
  layoutItem: StreamLayoutItem;
  turnIndent: TurnIndent;
  strategy: TurnContentStrategy;
  supportsTimelineCursor: boolean;
  onForkAssistantTurn?: AssistantTurnForkHandler;
  onSideChatAssistantTurn?: AssistantTurnSideChatHandler;
  onSendToMainChat?: SendToMainChatHandler;
}): ReactNode {
  if (!input.content) {
    return null;
  }

  const footerHost = input.layoutItem.completedFooter;
  const footer = footerHost ? (
    <CompletedTurnFooterRow
      strategy={input.strategy}
      items={footerHost.items}
      timing={footerHost.timing}
      startIndex={footerHost.startIndex}
      turnMetrics={footerHost.turnMetrics}
      nextTurnCursor={input.layoutItem.belowItem?.timelineCursor}
      supportsTimelineCursor={input.supportsTimelineCursor}
      onForkAssistantTurn={input.onForkAssistantTurn}
      onSideChatAssistantTurn={input.onSideChatAssistantTurn}
      onSendToMainChat={input.onSendToMainChat}
    />
  ) : null;
  const content = (
    <StreamItemWrapper gapBelow={input.layoutItem.gapBelow} turnIndent={input.turnIndent}>
      {input.content}
    </StreamItemWrapper>
  );

  if (input.layoutItem.frameOrder === "footer-then-content") {
    return (
      <>
        {footer}
        {content}
      </>
    );
  }

  return (
    <>
      {content}
      {footer}
    </>
  );
}

function renderListEmptyComponent(input: {
  renderModel: AgentStreamRenderModel;
  emptyStateStyle: StyleProp<ViewStyle>;
  emptyText: string;
}): ReactNode {
  if (
    input.renderModel.boundary.hasVirtualizedHistory ||
    input.renderModel.boundary.hasMountedHistory ||
    input.renderModel.boundary.hasLiveHead ||
    input.renderModel.auxiliary.pendingPermissions ||
    input.renderModel.auxiliary.turnFooter
  ) {
    return null;
  }

  return (
    <View style={input.emptyStateStyle}>
      <Text style={stylesheet.emptyStateText}>{input.emptyText}</Text>
    </View>
  );
}

export interface AgentStreamViewHandle {
  scrollToBottom(reason?: BottomAnchorLocalRequest["reason"]): void;
  prepareForViewportChange(): void;
}

export interface AgentStreamViewProps {
  agentId: string;
  serverId?: string;
  workspace?: WorkspaceRef;
  context: AgentScreenAgent;
  streamItems: StreamItem[];
  streamHead?: StreamItem[];
  pendingPermissions: Map<string, PendingPermission>;
  pendingMessageSubmissions?: readonly PendingMessageSubmission[];
  turnPresentation: TurnPresentation;
  routeBottomAnchorRequest?: BottomAnchorRouteRequest | null;
  isAuthoritativeHistoryReady?: boolean;
  isInitialHistoryLoading?: boolean;
  revealInitialHistory?: boolean;
  /** When supplied, the host pane owns the full-pane initial-fill loading overlay. */
  onInitialHistoryVisibilityChange?: (visible: boolean) => void;
  /** Tail space required by a transparent overlay rendered at the bottom edge. */
  bottomOverlayTailClearance?: number;
  /** Bottom offset required for controls floating above that overlay. */
  bottomOverlayControlClearance?: number;
  toast?: ToastApi | null;
  onOpenWorkspaceFile?: (request: WorkspaceFileOpenRequest) => void;
  /** Opens a sent chat history attachment; the owner of the stream builds the tab target. */
  onOpenChatHistory?: (request: ChatHistoryOpenRequest) => void;
  onOpenWorkspaceDirectory?: (directoryPath: string) => void;
  readOnly?: boolean;
  historyPagination?: {
    hasOlder: boolean;
    isLoadingOlder: boolean;
    progressKey: string | null;
    onLoadOlder: () => boolean | Promise<boolean>;
  };
}

const AGENT_CAPABILITY_FLAG_KEYS: (keyof AgentCapabilityFlags)[] = [
  "supportsStreaming",
  "supportsSessionPersistence",
  "supportsDynamicModes",
  "supportsMcpServers",
  "supportsReasoningStream",
  "supportsToolInvocations",
  "supportsRewindConversation",
  "supportsRewindFiles",
  "supportsRewindBoth",
];

const EMPTY_STREAM_HEAD: StreamItem[] = [];

function useRetainedValue<T>(value: T, active: boolean): T {
  const retainedRef = useRef(value);
  if (active) {
    retainedRef.current = value;
  }
  return active ? value : retainedRef.current;
}
const EMPTY_PENDING_MESSAGE_SUBMISSIONS: readonly PendingMessageSubmission[] = [];

function resolveBottomOverlayControlOffset(clearance: number | undefined): number {
  return Math.max(16, clearance ?? 0);
}

/**
 * Owns the reader's turn disclosure. `expandedTurnHostIds` holds the turns the reader opened.
 * `unfoldedTurnHostIds` holds turns that ended while the reader had a tool call or group open
 * inside them: they stay as they ran, since folding would move the rows being read. Scroll
 * position never keeps a finished turn open; the reading anchor absorbs the fold.
 */
function useTurnCollapseControl(input: {
  agentId: string;
  toolCallExpansion: ReturnType<typeof useAgentToolCallExpansion>;
}) {
  const [expandedTurnHostIds, setExpandedTurnHostIds] = useState<ReadonlySet<string>>(new Set());
  const [unfoldedTurnHostIds, setUnfoldedTurnHostIds] = useState<ReadonlySet<string>>(new Set());
  const [trackedAgentId, setTrackedAgentId] = useState(input.agentId);
  const [trackedLiveTurn, setTrackedLiveTurn] = useState<LiveTurnInfo | null>(null);

  const syncLiveTurn = useCallback(
    (nextLiveTurn: LiveTurnInfo | null) => {
      if (trackedAgentId !== input.agentId) {
        setTrackedAgentId(input.agentId);
        setTrackedLiveTurn(nextLiveTurn);
        if (expandedTurnHostIds.size > 0) setExpandedTurnHostIds(new Set());
        if (unfoldedTurnHostIds.size > 0) setUnfoldedTurnHostIds(new Set());
        return;
      }
      if (trackedLiveTurn?.hostId !== nextLiveTurn?.hostId) {
        if (
          trackedLiveTurn &&
          !unfoldedTurnHostIds.has(trackedLiveTurn.hostId) &&
          input.toolCallExpansion.hasOpenDisclosure(trackedLiveTurn.callIds)
        ) {
          setUnfoldedTurnHostIds(new Set(unfoldedTurnHostIds).add(trackedLiveTurn.hostId));
        }
        setTrackedLiveTurn(nextLiveTurn);
        return;
      }
      if (
        trackedLiveTurn &&
        nextLiveTurn &&
        trackedLiveTurn.callIds.length !== nextLiveTurn.callIds.length
      ) {
        setTrackedLiveTurn(nextLiveTurn);
      }
    },
    [
      expandedTurnHostIds,
      input.agentId,
      input.toolCallExpansion,
      trackedAgentId,
      trackedLiveTurn,
      unfoldedTurnHostIds,
    ],
  );

  const setTurnExpanded = useCallback((hostId: string, expanded: boolean) => {
    setExpandedTurnHostIds((previous) => {
      if (previous.has(hostId) === expanded) return previous;
      const next = new Set(previous);
      if (expanded) next.add(hostId);
      else next.delete(hostId);
      return next;
    });
  }, []);

  return { expandedTurnHostIds, unfoldedTurnHostIds, syncLiveTurn, setTurnExpanded };
}

// Keep entry/exit animations off on Android due to RN dispatchDraw crashes
// tracked in react-native-reanimated#8422.
const shouldDisableEntryExitAnimations = Platform.OS === "android";
const scrollIndicatorFadeIn = shouldDisableEntryExitAnimations ? undefined : FadeIn.duration(200);
const scrollIndicatorFadeOut = shouldDisableEntryExitAnimations ? undefined : FadeOut.duration(200);

function ScrollToBottomButton({
  nearBottom,
  isTimelineDetached,
  bottomOffset,
  onPress,
}: {
  nearBottom: NearBottom;
  isTimelineDetached: boolean;
  bottomOffset: number;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const isNearBottom = useIsNearBottom(nearBottom);
  const containerStyle = useMemo(
    () => [stylesheet.scrollToBottomContainer, { bottom: bottomOffset }],
    [bottomOffset],
  );
  if (isNearBottom && !isTimelineDetached) return null;
  return (
    <View style={containerStyle} dataSet={CHAT_COLUMN_RAIL_DATASET} pointerEvents="box-none">
      <Animated.View entering={scrollIndicatorFadeIn} exiting={scrollIndicatorFadeOut}>
        <Pressable
          style={stylesheet.scrollToBottomButton}
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={t("agentStream.scrollToBottom")}
          testID="scroll-to-bottom-button"
        >
          <ChevronDown size={24} color={stylesheet.scrollToBottomIcon.color} />
        </Pressable>
      </Animated.View>
    </View>
  );
}

const AgentStreamViewComponent = forwardRef<AgentStreamViewHandle, AgentStreamViewProps>(
  function AgentStreamView(
    {
      agentId,
      serverId,
      workspace,
      context,
      streamItems,
      streamHead: providedStreamHead,
      pendingPermissions,
      pendingMessageSubmissions = EMPTY_PENDING_MESSAGE_SUBMISSIONS,
      turnPresentation,
      routeBottomAnchorRequest = null,
      isAuthoritativeHistoryReady = true,
      isInitialHistoryLoading,
      revealInitialHistory,
      onInitialHistoryVisibilityChange,
      bottomOverlayTailClearance = 0,
      bottomOverlayControlClearance,
      toast,
      onOpenWorkspaceFile,
      onOpenChatHistory,
      onOpenWorkspaceDirectory,
      readOnly = false,
      historyPagination,
    },
    ref,
  ) {
    const { t } = useTranslation();
    const showThinking = useSettings((settings) => settings.showThinking);
    const showAccountHandoffMessages = useSettings(
      (settings) => settings.showAccountHandoffMessages,
    );
    const autoExpandReasoning = useSettings((settings) => settings.autoExpandReasoning);
    const chatDisplay = useSettings((settings) => settings.chatDisplay);
    const contentMaxWidth = useSettings(resolveContentMaxWidth);
    const viewportRef = useRef<StreamViewportHandle | null>(null);
    const pendingClientMessageIds = useMemo(
      () => new Set(pendingMessageSubmissions.map((submission) => submission.clientMessageId)),
      [pendingMessageSubmissions],
    );
    const isMobile = useIsCompactFormFactor();
    const streamRenderStrategy = useMemo(
      () =>
        resolveStreamRenderStrategy({
          platform: Platform.OS,
          isMobileBreakpoint: isMobile,
        }),
      [isMobile],
    );
    const nearBottom = useNearBottom(agentId);
    const [expandedInlineToolCallIds, setExpandedInlineToolCallIds] = useState<Set<string>>(
      new Set(),
    );
    const toolCallExpansion = useAgentToolCallExpansion(agentId);
    const userMessageExpansion = useAgentUserMessageExpansion(agentId);
    const expandedToolCallGroups = useExpandedToolCallGroups(toolCallExpansion);
    // Get serverId (fallback to agent's serverId if not provided)
    const resolvedServerId = serverId ?? context.serverId ?? "";
    const transformTimelineItem = useInstalledTimelineTransform(resolvedServerId);

    const client = useSessionStore((state) => state.sessions[resolvedServerId]?.client ?? null);
    const sessionStreamHead = useSessionStore((state) =>
      state.sessions[resolvedServerId]?.agentStreamHead?.get(agentId),
    );
    const streamHead = providedStreamHead ?? sessionStreamHead;
    const forkAgent = useForkAgent({ serverId: resolvedServerId, toast, readOnly });
    // Read-only panes and one-chat surfaces (a Bot's chat) never offer Fork.
    const forkAllowed = useForkAllowed(readOnly);
    // A chat that can move keeps the menu where forking itself is hidden.
    const forkMenuShown = useForkMove() !== null && !readOnly ? true : forkAllowed;
    const sideChatSourceAgentId = useSessionStore((state) => {
      const session = state.sessions[resolvedServerId];
      const agent = session?.agents?.get(agentId) ?? session?.agentDetails?.get(agentId);
      return readSideChatSourceAgentId(agent?.labels);
    });
    const openSideChat = useOpenSideChat({ serverId: resolvedServerId, toast, readOnly });
    const sendToMainChat = useSendToMainChat({
      serverId: resolvedServerId,
      sourceAgentId: sideChatSourceAgentId,
      toast,
    });
    const supportsAgentForkContextCursor = useSessionStore(
      (state) =>
        state.sessions[resolvedServerId]?.serverInfo?.features?.agentForkContextCursor === true,
    );
    const timelineEpoch = useSessionStore(
      (state) => state.sessions[resolvedServerId]?.agentTimelineCursor.get(agentId)?.epoch ?? null,
    );
    const timelineRewindSeq = useSessionStore((state) => {
      const rewind = state.sessions[resolvedServerId]?.agentTimelineLatestRewind.get(agentId);
      return rewind && rewind.epoch === timelineEpoch ? rewind.seq : null;
    });
    const isTimelineDetached = useSessionStore(
      (state) => state.sessions[resolvedServerId]?.agentTimelineHasNewer.get(agentId) === true,
    );

    const workspaceRoot = context.cwd?.trim() || "";
    const agentHistoryPagination = useLoadOlderAgentHistory({
      serverId: resolvedServerId,
      agentId,
      toast,
    });
    const {
      isLoadingOlder: remoteIsLoadingOlder,
      hasOlder: remoteHasOlder,
      progressKey: remoteProgressKey,
      loadOlder: loadRemoteOlder,
    } = historyPagination
      ? {
          isLoadingOlder: historyPagination.isLoadingOlder,
          hasOlder: historyPagination.hasOlder,
          progressKey: historyPagination.progressKey,
          loadOlder: historyPagination.onLoadOlder,
        }
      : agentHistoryPagination;

    const isActive = useRetainedPanelActive();
    const openInlineFile = useStableEvent(
      (location: WorkspaceFileLocation, disposition: OpenFileDisposition) => {
        if (onOpenWorkspaceFile) {
          onOpenWorkspaceFile({ location, disposition });
        } else if (context.workspaceId) {
          navigateToWorkspace({
            serverId: resolvedServerId,
            workspaceId: context.workspaceId,
            target: createWorkspaceFileTabTarget(location),
          });
        }
      },
    );
    const openInlineDirectory = useStableEvent((directoryPath: string) => {
      const targetPath = workspaceRoot
        ? buildAbsoluteExplorerPath({ workspaceRoot, entryPath: directoryPath })
        : directoryPath;
      onOpenWorkspaceDirectory?.(targetPath);
    });
    const openInlineOutsideDirectory = useOpenOutsideWorkspaceFolder(resolvedServerId);
    const inlinePathOpener = useMemo(
      () =>
        createInlinePathOpener({
          workspaceRoot,
          resolveRelativeFiles: true,
          client,
          openFile: openInlineFile,
          openDirectory: openInlineDirectory,
          openOutsideDirectory: openInlineOutsideDirectory,
        }),
      [workspaceRoot, client, openInlineFile, openInlineDirectory, openInlineOutsideDirectory],
    );
    useEffect(() => {
      if (!isActive) inlinePathOpener.cancel();
      return () => inlinePathOpener.cancel();
    }, [inlinePathOpener, isActive]);
    const handleInlinePathPress = useStableEvent(
      (target: InlinePathTarget, disposition: OpenFileDisposition) => {
        if (isActive) void inlinePathOpener.open(target, disposition);
      },
    );

    const handleToolCallOpenFile = useStableEvent((filePath: string) => {
      handleInlinePathPress({ raw: filePath, path: filePath }, "preferred");
    });

    const onOpenWebUrl = useLocalWebPreviewLinks({
      serverId: resolvedServerId,
      workspaceId: context.workspaceId,
      client,
      isCompact: isMobile,
      toast,
    });

    // Only Electron has the general in-app browser. Local links use App Preview.
    const openUrlInApp = useMemo(() => {
      if (!getIsElectron()) {
        return undefined;
      }
      return (url: string) => {
        if (onOpenWebUrl(url)) return;
        const workspaceKey = buildWorkspaceTabPersistenceKey({
          serverId: resolvedServerId,
          workspaceId: context.workspaceId ?? "",
        });
        if (!workspaceKey) {
          return;
        }
        openUrlInBrowserTab({ workspaceKey, url });
      };
    }, [context.workspaceId, resolvedServerId, onOpenWebUrl]);

    const handleForkAssistantTurn: AssistantTurnForkHandler = useStableEvent(
      async ({ target, boundary }) => {
        await forkAgent({
          agentId,
          agent: context,
          workspaceId: context.workspaceId,
          target,
          boundary,
        });
      },
    );

    // The in-flight turn forks with no boundary at all: `selectForkContextRows`
    // projects the whole timeline when neither boundary field is given, so the
    // fork carries everything up to now, including the response still streaming
    // in front of the user.
    const handleForkInFlightTurn: InFlightTurnForkHandler = useStableEvent(async (target) => {
      await forkAgent({
        agentId,
        agent: context,
        workspaceId: context.workspaceId,
        target,
      });
    });

    const resolveMessageForkBoundary = useStableEvent(
      (
        item: Pick<StreamItem, "timelineCursor"> & { messageId?: string },
      ): ForkAgentBoundary | undefined => {
        if (supportsAgentForkContextCursor && item.timelineCursor) {
          return {
            boundaryCursor: { epoch: item.timelineCursor.epoch, seq: item.timelineCursor.seq },
            ...(item.messageId ? { boundaryMessageId: item.messageId } : {}),
          };
        }
        return item.messageId ? { boundaryMessageId: item.messageId } : undefined;
      },
    );

    const handleSideChatAssistantTurn: AssistantTurnSideChatHandler = useStableEvent(
      async ({ boundary, anchorText }) => {
        await openSideChat({
          agentId,
          agent: context,
          workspaceId: context.workspaceId,
          boundary,
          anchorText,
        });
      },
    );

    const handleSideChatInFlightTurn: InFlightTurnSideChatHandler = useStableEvent(async () => {
      await openSideChat({
        agentId,
        agent: context,
        workspaceId: context.workspaceId,
      });
    });

    // Freeze stream presentation while this tab slot is hidden to prevent offscreen
    // cell-window and turn-lifecycle renders from background agents.
    // When isActive flips back to true, the context change triggers a re-render and
    // the component reads the current (fresh) streamItems/streamHead from props.
    const effectiveStreamItems = useRetainedValue(streamItems, isActive);
    const effectiveStreamHead = useRetainedValue(streamHead, isActive);
    const effectiveTurnPresentation = useRetainedValue(turnPresentation, isActive);
    const isTurnActive = effectiveTurnPresentation.isActive;
    const turnCollapse = useTurnCollapseControl({
      agentId,
      toolCallExpansion,
    });
    const { expandedTurnHostIds, unfoldedTurnHostIds } = turnCollapse;
    const pendingPermissionItems = useMemo(
      () => Array.from(pendingPermissions.values()).filter((perm) => perm.agentId === agentId),
      [pendingPermissions, agentId],
    );

    const presentStream = useMemo(() => createStreamPresentation(), []);
    const presentation = useMemo(
      () =>
        presentStream({
          tail: effectiveStreamItems,
          head: effectiveStreamHead ?? EMPTY_STREAM_HEAD,
          transform: transformTimelineItem,
          display: chatDisplay,
          autoExpandReasoning,
          expandedTurnHostIds,
          unfoldedTurnHostIds,
          isTurnActive,
          showThinking,
          showAccountHandoffMessages,
          activeTurnId: effectiveTurnPresentation.turnId,
          hasPendingPermission: pendingPermissionItems.length > 0,
        }),
      [
        presentStream,
        pendingPermissionItems.length,
        effectiveStreamItems,
        effectiveStreamHead,
        transformTimelineItem,
        chatDisplay,
        showThinking,
        showAccountHandoffMessages,
        autoExpandReasoning,
        expandedTurnHostIds,
        unfoldedTurnHostIds,
        isTurnActive,
        effectiveTurnPresentation.turnId,
      ],
    );
    turnCollapse.syncLiveTurn(presentation.turns.liveTurn);
    const {
      start: historyWindowStart,
      hasLocalHistory,
      revealLoadedHistory,
      loadOlder,
    } = useStreamHistoryWindow({
      items: presentation.tail,
      loadRemoteOlder,
    });
    const isLoadingOlder = remoteIsLoadingOlder;
    const hasOlder = hasLocalHistory || remoteHasOlder;
    const progressKey = `${remoteProgressKey ?? "local"}:${historyWindowStart}`;

    const baseRenderModel = useMemo(() => {
      return buildAgentStreamRenderModel({
        isTurnActive,
        activeTurnStartedAt: effectiveTurnPresentation.startedAt,
        tail: presentation.tail,
        head: presentation.head,
        platform: isWeb ? "web" : "native",
        isMobileBreakpoint: isMobile,
        historyStart: historyWindowStart,
      });
    }, [
      isMobile,
      isTurnActive,
      presentation.head,
      presentation.tail,
      effectiveTurnPresentation.startedAt,
      historyWindowStart,
    ]);
    const streamLayout = useMemo(
      () =>
        layoutStream({
          strategy: streamRenderStrategy,
          isTurnActive,
          history: baseRenderModel.history,
          liveHead: baseRenderModel.segments.liveHead,
          timingByItemId: baseRenderModel.turnTiming.byItemId,
        }),
      [
        baseRenderModel.history,
        baseRenderModel.segments.liveHead,
        baseRenderModel.turnTiming.byItemId,
        isTurnActive,
        streamRenderStrategy,
      ],
    );
    const handleTimelineHistoryLoadError = useCallback(() => {
      toast?.error(t("agentStream.historyLoadFailed"));
    }, [t, toast]);
    // Chat find and the chat outline address messages, and an assistant message is a
    // group of block rows, so these hold message ids and never row ids. Only the head
    // changes per streamed delta, so the history set is keyed on mounted history alone.
    const mountedHistoryMessageIds = useMemo(
      () => new Set(baseRenderModel.history.map(getStreamItemMessageId)),
      [baseRenderModel.history],
    );
    const mountedMessageIds = useMemo(() => {
      const liveHeadMessageIds = new Set(
        baseRenderModel.segments.liveHead.map(getStreamItemMessageId),
      );
      return {
        has: (messageId: string) =>
          mountedHistoryMessageIds.has(messageId) || liveHeadMessageIds.has(messageId),
      };
    }, [baseRenderModel.segments.liveHead, mountedHistoryMessageIds]);
    const outlineRail = useChatOutlineRail();
    const outlineInset = outlineRail.inset;
    const chatOutline = useChatOutline({
      agentId,
      serverId: resolvedServerId,
      timelineEpoch,
      tail: effectiveStreamItems,
      head: effectiveStreamHead,
      enabled: outlineRail.enabled,
      viewportRef,
      onJumpError: handleTimelineHistoryLoadError,
      mountedHistoryMessageIds,
      revealLoadedMessage: revealLoadedHistory,
    });

    // Lets the Bot's Computer pane scroll this conversation to the message behind an Activity row.
    useEffect(
      () =>
        registerAgentMessageScroller(resolvedServerId, agentId, (messageId) =>
          viewportRef.current?.scrollToMessage?.(messageId),
        ),
      [agentId, resolvedServerId],
    );

    useImperativeHandle(
      ref,
      () => ({
        scrollToBottom(reason = "jump-to-bottom") {
          viewportRef.current?.scrollToBottom(reason);
        },
        prepareForViewportChange() {
          viewportRef.current?.prepareForViewportChange();
        },
      }),
      [],
    );

    const scrollToBottom = useCallback(() => {
      if (!isTimelineDetached) {
        viewportRef.current?.scrollToBottom("jump-to-bottom");
        return;
      }
      void returnToTimelineTail({
        fetchTail: () =>
          getHostRuntimeStore().fetchAgentTimeline(resolvedServerId, agentId, {
            ...planTimelineTailFetch(),
          }),
        scrollToBottom: () => viewportRef.current?.scrollToBottom("jump-to-bottom"),
        onError: handleTimelineHistoryLoadError,
      });
    }, [agentId, handleTimelineHistoryLoadError, isTimelineDetached, resolvedServerId]);

    const setInlineDetailsExpanded = useCallback(
      (itemId: string, expanded: boolean) => {
        if (!streamRenderStrategy.shouldDisableParentScrollOnInlineDetailsExpansion()) {
          return;
        }
        setExpandedInlineToolCallIds((previous) => {
          const next = new Set(previous);
          if (expanded) {
            next.add(itemId);
          } else {
            next.delete(itemId);
          }
          return next;
        });
      },
      [streamRenderStrategy],
    );

    // The summary line holds its row around this; chat find opens a turn without a hold.
    const { setTurnExpanded } = turnCollapse;
    // Chat find reveals a match inside a collapsed turn by opening the turn first.
    const revealLoadedMessage = useStableEvent((messageId: string): boolean => {
      const hostId = presentation.turns.hostIdByFoldedMessageId.get(messageId);
      if (hostId && !expandedTurnHostIds.has(hostId)) {
        setTurnExpanded(hostId, true);
        return true;
      }
      return revealLoadedHistory(messageId);
    });
    // Read through a stable event so a collapse rerun does not change the renderer identity;
    // nested rows are revised through `historyRowRevision`.
    const getTurnIndent = useStableEvent((layoutItem: StreamLayoutItem): TurnIndent => {
      const { nestedItemIds } = presentation.turns;
      const { item } = layoutItem;
      if (nestedItemIds.has(item.id)) {
        const below = layoutItem.belowItem;
        return below && nestedItemIds.has(below.id) ? "nested" : "lastNested";
      }
      return item.kind === "turn_summary" && item.expanded ? "openedHost" : "none";
    });

    const setToolCallGroupExpanded = toolCallExpansion.setGroupExpanded;

    const hasOlderHistory = Boolean(remoteHasOlder);
    const firstUserMessageId = useMemo(
      () => effectiveStreamItems.find((entry) => entry.kind === "user_message")?.id ?? null,
      [effectiveStreamItems],
    );
    const activeSegmentStartSeq = useSessionStore(
      (state) =>
        state.sessions[resolvedServerId]?.agentTimelineCursor.get(agentId)?.activeSegmentStartSeq ??
        0,
    );

    const renderUserMessageItem = useCallback(
      (layoutItem: StreamLayoutItem, item: Extract<StreamItem, { kind: "user_message" }>) => {
        const canRewindPrompt = isPromptInActiveSegment(item.timelineCursor, activeSegmentStartSeq);
        return (
          <ScheduledTurnMark
            serverId={resolvedServerId}
            agentId={agentId}
            text={item.text}
            isFirstUserMessage={item.id === firstUserMessageId}
            hasOlderHistory={hasOlderHistory}
          >
            <UserMessage
              onRewindAlternative={forkAllowed ? handleForkInFlightTurn : undefined}
              onAskInSideChat={
                forkAllowed
                  ? () => {
                      void openSideChat({
                        agentId,
                        agent: context,
                        workspaceId: context.workspaceId,
                        boundary: resolveMessageForkBoundary(item),
                        anchorText: item.text,
                      });
                    }
                  : undefined
              }
              onSendToMainChat={sendToMainChat}
              sideChatKey={forkAllowed ? item.id : undefined}
              itemId={item.id}
              serverId={resolvedServerId}
              agentId={agentId}
              messageId={item.messageId}
              message={item.text}
              sender={item.sender}
              images={item.images}
              inlineImages={item.inlineImages}
              attachments={item.attachments}
              onOpenWorkspaceFile={onOpenWorkspaceFile}
              chatHistoryMessageKey={chatHistoryMessageKey(item)}
              onOpenChatHistory={onOpenChatHistory}
              timestamp={item.timestamp.getTime()}
              capabilities={canRewindPrompt ? context.capabilities : undefined}
              client={client}
              isFirstInGroup={layoutItem.isFirstInUserGroup}
              isLastInGroup={layoutItem.isLastInUserGroup}
              isPending={
                item.clientMessageId !== undefined &&
                pendingClientMessageIds.has(item.clientMessageId)
              }
            />
            <SentMessageReactions messageId={item.messageId} />
          </ScheduledTurnMark>
        );
      },
      [
        activeSegmentStartSeq,
        onOpenWorkspaceFile,
        context,
        forkAllowed,
        handleForkInFlightTurn,
        openSideChat,
        resolveMessageForkBoundary,
        sendToMainChat,
        agentId,
        client,
        pendingClientMessageIds,
        resolvedServerId,
        onOpenChatHistory,
        firstUserMessageId,
        hasOlderHistory,
      ],
    );

    const renderAssistantMessageItem = useCallback(
      (layoutItem: StreamLayoutItem, item: Extract<StreamItem, { kind: "assistant_message" }>) => {
        const failure = readFailedReply(item.messageId, item.text);
        if (failure)
          return (
            <FailedReplyCard
              failure={failure}
              serverId={resolvedServerId}
              agentId={agentId}
              itemId={item.id}
              readOnly={readOnly}
            />
          );
        return (
          <AssistantFileLinkResolverProvider
            client={client}
            serverId={resolvedServerId}
            workspace={workspace}
            workspaceRoot={workspaceRoot}
            onOpenWorkspaceFile={handleInlinePathPress}
            openUrlInApp={openUrlInApp}
            onOpenWebUrl={onOpenWebUrl}
            toast={toast}
          >
            <ChatFindExpansion messageId={getStreamItemMessageId(item)}>
              {(renderFullContent) => (
                <AssistantMessage
                  renderFullContent={renderFullContent}
                  occurrenceKey={createAssistantImageOccurrenceKey({ agentId, itemId: item.id })}
                  sideChatKey={forkAllowed ? item.id : undefined}
                  message={item.text}
                  timestamp={item.timestamp.getTime()}
                  workspaceRoot={workspaceRoot}
                  serverId={resolvedServerId}
                  client={client}
                  spacing={layoutItem.assistantSpacing}
                  phase={layoutItem.phase}
                />
              )}
            </ChatFindExpansion>
          </AssistantFileLinkResolverProvider>
        );
      },
      [
        agentId,
        client,
        forkAllowed,
        handleInlinePathPress,
        openUrlInApp,
        onOpenWebUrl,
        readOnly,
        resolvedServerId,
        toast,
        workspace,
        workspaceRoot,
      ],
    );

    const renderSingleToolCallItem = useCallback(
      (
        item: Extract<StreamItem, { kind: "tool_call" }>,
        isLastInSequence: boolean,
        options: { maxDetailHeight?: number; standalone?: boolean } = {},
      ) => {
        const { payload } = item;

        if (payload.source === "agent") {
          const data = payload.data;

          if (
            data.name === "speak" &&
            data.detail.type === "unknown" &&
            typeof data.detail.input === "string" &&
            data.detail.input.trim()
          ) {
            return (
              <SpeakMessage message={data.detail.input} timestamp={item.timestamp.getTime()} />
            );
          }

          return (
            <BotsTimelineToolRow
              serverId={resolvedServerId}
              agentId={agentId}
              workspaceId={context.workspaceId}
              active={isActive}
              readOnly={readOnly}
              toolName={data.name}
              status={data.status}
              detail={data.detail}
            >
              <ConversationMcpToolRow
                serverId={resolvedServerId}
                agentId={agentId}
                workspaceId={context.workspaceId}
                workspaceRoot={workspaceRoot}
                active={isActive}
                readOnly={readOnly}
                data={data}
              >
                <ScheduleToolRow
                  serverId={resolvedServerId}
                  toolName={data.name}
                  status={data.status}
                  detail={data.detail}
                  readOnly={readOnly}
                >
                  <ToolCallSlot
                    itemId={item.id}
                    agentId={agentId}
                    itemTimestampMs={item.timestamp.getTime()}
                    onInlineDetailsExpandedChangeByItemId={setInlineDetailsExpanded}
                    toolName={data.name}
                    mcp={data.mcp}
                    error={data.error}
                    status={data.status}
                    detail={retryLineDetail(data)}
                    cwd={context.cwd}
                    serverId={resolvedServerId}
                    metadata={data.metadata}
                    isLastInSequence={isLastInSequence}
                    onOpenFilePath={handleToolCallOpenFile}
                    standalone={options.standalone}
                    maxDetailHeight={options.maxDetailHeight}
                  />
                </ScheduleToolRow>
              </ConversationMcpToolRow>
            </BotsTimelineToolRow>
          );
        }

        const data = payload.data;
        return (
          <ToolCallSlot
            itemId={item.id}
            agentId={agentId}
            itemTimestampMs={item.timestamp.getTime()}
            onInlineDetailsExpandedChangeByItemId={setInlineDetailsExpanded}
            toolName={data.toolName}
            args={data.arguments}
            result={data.result}
            status={data.status}
            isLastInSequence={isLastInSequence}
            onOpenFilePath={handleToolCallOpenFile}
            standalone={options.standalone}
            maxDetailHeight={options.maxDetailHeight}
          />
        );
      },
      [
        agentId,
        context.cwd,
        context.workspaceId,
        isActive,
        readOnly,
        resolvedServerId,
        setInlineDetailsExpanded,
        handleToolCallOpenFile,
        workspaceRoot,
      ],
    );

    // Read through a stable event so live group updates do not change the renderer identity
    // every tick; history hosts whose group changed are revised through `historyRowRevision`.
    const getToolCallGroup = useStableEvent((hostId: string) =>
      presentation.groupsByHostId.get(hostId),
    );
    const renderToolCallItem = useCallback(
      (
        layoutItem: StreamLayoutItem,
        item: Extract<StreamItem, { kind: "tool_call" | "thought" }>,
      ) => {
        const group = getToolCallGroup(item.id);
        // Standalone non-groupable tool calls (`plan`, `speak`) keep their dedicated renderers in `renderSingleToolCallItem`.
        if (
          !group &&
          item.kind === "tool_call" &&
          (!isGroupableToolCall(item, autoExpandReasoning) ||
            // Amble: the lone row the group component draws has no card under it.
            (item.payload.source === "agent" && drawsCardWhenAlone(item.payload.data)))
        ) {
          return renderSingleToolCallItem(item, layoutItem.isLastInToolSequence);
        }
        const expanded = group ? expandedToolCallGroups.has(group.run.id) : false;
        return (
          <ToolCallRunRow
            item={item}
            group={group}
            isGroupExpanded={expanded}
            isLastInSequence={layoutItem.isLastInToolSequence}
            cwd={context.cwd}
            serverId={resolvedServerId}
            autoExpandReasoning={autoExpandReasoning}
            onGroupExpandedChange={setToolCallGroupExpanded}
            onOpenFilePath={handleToolCallOpenFile}
            onInlineDetailsExpandedChangeByItemId={setInlineDetailsExpanded}
          >
            {group && expanded
              ? group.run.calls.map((call, index) => (
                  <React.Fragment key={call.id}>
                    {call.kind === "thought" ? (
                      // Reasoning is grouped only while Expand thinking is off, so an opened
                      // group shows each thought as a closed row like any other call.
                      <ThoughtSlot
                        itemId={call.id}
                        text={call.text}
                        status={call.status}
                        isLastInSequence={index === group.run.calls.length - 1}
                        defaultExpanded={false}
                        maxDetailHeight={TOOL_CALL_RUN_DETAIL_MAX_HEIGHT}
                        standalone={false}
                        onInlineDetailsExpandedChangeByItemId={setInlineDetailsExpanded}
                      />
                    ) : (
                      renderSingleToolCallItem(call, index === group.run.calls.length - 1, {
                        maxDetailHeight: TOOL_CALL_RUN_DETAIL_MAX_HEIGHT,
                        standalone: false,
                      })
                    )}
                  </React.Fragment>
                ))
              : null}
          </ToolCallRunRow>
        );
      },
      [
        autoExpandReasoning,
        context.cwd,
        expandedToolCallGroups,
        getToolCallGroup,
        handleToolCallOpenFile,
        renderSingleToolCallItem,
        resolvedServerId,
        setInlineDetailsExpanded,
        setToolCallGroupExpanded,
      ],
    );

    const renderStreamItemContent = useCallback(
      (item: StreamItem, layoutItem: StreamLayoutItem) => {
        switch (item.kind) {
          case "user_message":
            return renderUserMessageItem(layoutItem, item);

          case "assistant_message":
            return renderAssistantMessageItem(layoutItem, item);

          case "thought":
            return renderToolCallItem(layoutItem, item);

          case "tool_call":
            return renderToolCallItem(layoutItem, item);

          case "turn_summary":
            return <TurnSummaryLine item={item} onExpandedChange={setTurnExpanded} />;

          case "notification":
            return item.nudgeId ? (
              <View>
                <Notification level={item.level} message={hideProductCodes(item.message)} />
                <NudgeMute serverId={resolvedServerId} agentId={agentId} nudgeId={item.nudgeId} />
              </View>
            ) : (
              <Notification level={item.level} message={hideProductCodes(item.message)} />
            );

          case "todo_list":
            return <TodoListCard items={item.items} activity={item.activity} />;

          case "compaction":
            return (
              <CompactionMarker
                status={item.status}
                trigger={item.trigger}
                preTokens={item.preTokens}
              />
            );

          case "provider_switch":
            return (
              <ProviderSwitchMarker
                serverId={resolvedServerId}
                fromProvider={item.fromProvider}
                toProvider={item.toProvider}
                fromModel={item.fromModel}
                toModel={item.toModel}
                context={item.context}
              />
            );

          case "plugin":
            return (
              <PluginTimelineItemView agentId={agentId} item={item} serverId={resolvedServerId} />
            );

          default:
            return null;
        }
      },
      [
        agentId,
        renderUserMessageItem,
        renderAssistantMessageItem,
        renderToolCallItem,
        setTurnExpanded,
        resolvedServerId,
      ],
    );

    const bottomTurnFooterHost = streamLayout.auxiliaryTurnFooter;

    const renderStreamItem = useCallback<RenderStreamItem>(
      (item, layoutItem) => {
        const content = renderStreamItemContent(item, layoutItem);
        return renderStreamItemWithTurnFooter({
          content,
          layoutItem,
          turnIndent: getTurnIndent(layoutItem),
          strategy: streamRenderStrategy,
          supportsTimelineCursor: supportsAgentForkContextCursor,
          onForkAssistantTurn: forkMenuShown ? handleForkAssistantTurn : undefined,
          onSideChatAssistantTurn: forkAllowed ? handleSideChatAssistantTurn : undefined,
          onSendToMainChat: sendToMainChat,
        });
      },
      [
        forkMenuShown,
        getTurnIndent,
        handleForkAssistantTurn,
        handleSideChatAssistantTurn,
        forkAllowed,
        renderStreamItemContent,
        sendToMainChat,
        streamRenderStrategy,
        supportsAgentForkContextCursor,
      ],
    );

    const pendingPermissionsNode = useMemo(
      () =>
        renderPendingPermissionsNode({
          serverId: resolvedServerId,
          pendingPermissions: pendingPermissionItems,
          client,
        }),
      [client, pendingPermissionItems, resolvedServerId],
    );
    const activeTurnActivity = useMemo(
      () =>
        isTurnActive
          ? deriveTurnActivity([...baseRenderModel.history, ...baseRenderModel.segments.liveHead])
          : null,
      [baseRenderModel.history, baseRenderModel.segments.liveHead, isTurnActive],
    );
    const turnFooterNode = useMemo(
      () =>
        isTurnActive || bottomTurnFooterHost ? (
          <TurnFooter
            isRunning={isTurnActive}
            inFlightTurnStartedAt={baseRenderModel.turnTiming.runningStartedAt}
            activity={activeTurnActivity}
            host={bottomTurnFooterHost}
            strategy={streamRenderStrategy}
            supportsTimelineCursor={supportsAgentForkContextCursor}
            onForkAssistantTurn={forkMenuShown ? handleForkAssistantTurn : undefined}
            onForkInFlightTurn={forkMenuShown ? handleForkInFlightTurn : undefined}
            onSideChatAssistantTurn={forkAllowed ? handleSideChatAssistantTurn : undefined}
            onSideChatInFlightTurn={forkAllowed ? handleSideChatInFlightTurn : undefined}
            onSendToMainChat={sendToMainChat}
          />
        ) : null,
      [
        forkMenuShown,
        handleForkAssistantTurn,
        handleForkInFlightTurn,
        handleSideChatAssistantTurn,
        handleSideChatInFlightTurn,
        forkAllowed,
        isTurnActive,
        activeTurnActivity,
        baseRenderModel.turnTiming.runningStartedAt,
        bottomTurnFooterHost,
        sendToMainChat,
        streamRenderStrategy,
        supportsAgentForkContextCursor,
      ],
    );
    const renderModel = useMemo<AgentStreamRenderModel>(() => {
      return {
        ...baseRenderModel,
        boundary: baseRenderModel.boundary,
        auxiliary: {
          pendingPermissions: pendingPermissionsNode,
          turnFooter: turnFooterNode,
        },
      };
    }, [baseRenderModel, pendingPermissionsNode, turnFooterNode]);

    const emptyStateStyle = useMemo(() => [stylesheet.emptyState, stylesheet.contentWrapper], []);
    const scrollToBottomOffset = resolveBottomOverlayControlOffset(bottomOverlayControlClearance);
    const listEmptyComponent = useMemo(
      () =>
        renderListEmptyComponent({
          renderModel,
          emptyStateStyle,
          emptyText: t("agentStream.empty"),
        }),
      [renderModel, emptyStateStyle, t],
    );

    const { boundary, auxiliary } = renderModel;

    const layoutHistoryItemById = useMemo(() => {
      const itemById = new Map<string, StreamLayoutItem>();
      for (const item of streamLayout.history) {
        itemById.set(item.item.id, item);
      }
      return itemById;
    }, [streamLayout.history]);

    const layoutLiveHeadItemById = useMemo(() => {
      const itemById = new Map<string, StreamLayoutItem>();
      for (const item of streamLayout.liveHead) {
        itemById.set(item.item.id, item);
      }
      return itemById;
    }, [streamLayout.liveHead]);

    const handleReadingPositionChange = useStableEvent((rowId: string | null) => {
      const row =
        rowId === null
          ? undefined
          : (layoutHistoryItemById.get(rowId) ?? layoutLiveHeadItemById.get(rowId));
      chatOutline.reportReadingPosition(row?.item.timelineCursor?.seq ?? null);
    });

    const renderHistoryRow = useCallback(
      (item: StreamItem) =>
        renderStreamRow({
          item,
          layoutItemById: layoutHistoryItemById,
          renderStreamItem,
          viewportRef,
        }),
      [layoutHistoryItemById, renderStreamItem],
    );

    const renderHistoryVirtualizedRow = useCallback<
      StreamSegmentRenderers["renderHistoryVirtualizedRow"]
    >((item) => renderHistoryRow(item), [renderHistoryRow]);
    const renderHistoryMountedRow = useCallback<StreamSegmentRenderers["renderHistoryMountedRow"]>(
      (item) => renderHistoryRow(item),
      [renderHistoryRow],
    );
    // useStableEvent keeps the function reference stable across flushes.
    // layoutLiveHeadItemById and renderStreamItem are read from the ref at call time,
    // so the live-head render always uses the latest layout without causing renderers
    // to be a new object on every text-chunk flush.
    const renderLiveHeadRow: StreamSegmentRenderers["renderLiveHeadRow"] = useStableEvent(
      (item: StreamItem) =>
        renderStreamRow({
          item,
          layoutItemById: layoutLiveHeadItemById,
          renderStreamItem,
          viewportRef,
        }),
    );
    const insideChatFooter = useInsidePluginChatFooter();
    const hasChatFooterItems = useInstalledPlugins().some(
      (plugin) => plugin.serverId === resolvedServerId && plugin.chatFooterItems.length > 0,
    );
    const pluginFooters = useMemo(
      () =>
        !readOnly && !insideChatFooter && hasChatFooterItems ? (
          <PluginChatFooterItems agentId={agentId} serverId={resolvedServerId} />
        ) : null,
      [readOnly, insideChatFooter, hasChatFooterItems, agentId, resolvedServerId],
    );
    const renderLiveAuxiliary = useCallback<StreamSegmentRenderers["renderLiveAuxiliary"]>(() => {
      const existingTailSpacing =
        auxiliary.turnFooter && !auxiliary.pendingPermissions ? TURN_FOOTER_BOTTOM_SPACING : 0;
      const bottomOverlayInset = resolveBottomOverlayTailInset({
        requiredTailClearance: bottomOverlayTailClearance,
        existingTailSpacing,
      });
      return renderLiveAuxiliaryNode({
        pendingPermissions: auxiliary.pendingPermissions,
        turnFooter: auxiliary.turnFooter,
        bottomOverlayInset,
      });
    }, [auxiliary.pendingPermissions, auxiliary.turnFooter, bottomOverlayTailClearance]);

    const renderers = useMemo<StreamSegmentRenderers>(
      () => ({
        renderHistoryVirtualizedRow,
        renderHistoryMountedRow,
        renderLiveHeadRow,
        renderLiveAuxiliary,
      }),
      [
        renderHistoryVirtualizedRow,
        renderHistoryMountedRow,
        renderLiveHeadRow,
        renderLiveAuxiliary,
      ],
    );

    const streamScrollEnabled =
      !streamRenderStrategy.shouldDisableParentScrollOnInlineDetailsExpansion() ||
      expandedInlineToolCallIds.size === 0;
    const { nestedItemIds } = presentation.turns;
    const historyRowRevision = useMemo(
      () => ({
        contentById: {
          has: (id: string) => presentation.historyGroupUpdatesByHostId.has(id),
        },
        displayStateById: {
          // An opened lone call also marks its future group open; that row stays unrevised
          // until a group actually forms there.
          has: (id: string) =>
            (expandedToolCallGroups.has(id) && getToolCallGroup(id) !== undefined) ||
            nestedItemIds.has(id),
        },
        globalDisplayState: isMobile,
      }),
      [
        expandedToolCallGroups,
        getToolCallGroup,
        isMobile,
        nestedItemIds,
        presentation.historyGroupUpdatesByHostId,
      ],
    );

    const findItems = useMemo(
      () => [...effectiveStreamItems, ...(effectiveStreamHead ?? [])],
      [effectiveStreamItems, effectiveStreamHead],
    );
    const resolveSideChatSelectionTarget = useStableEvent((key: string) => {
      if (!forkAllowed) return undefined;
      const item = findItems.find(
        (entry): entry is Extract<StreamItem, { kind: "user_message" | "assistant_message" }> =>
          entry.id === key && (entry.kind === "user_message" || entry.kind === "assistant_message"),
      );
      if (!item) return undefined;
      return {
        key,
        onSelect: (selectedText: string) => {
          void openSideChat({
            agentId,
            agent: context,
            workspaceId: context.workspaceId,
            boundary: resolveMessageForkBoundary(item),
            anchorText: selectedText,
          });
        },
      };
    });
    const streamListNode = (
      <SideChatSelectionSurface
        enabled={forkAllowed}
        resolveTarget={resolveSideChatSelectionTarget}
      >
        {streamRenderStrategy.render({
          readingRowReplacements: presentation.readingRowReplacements,
          agentId,
          segments: renderModel.segments,
          historyRowRevision,
          liveHeadRowRevision: expandedToolCallGroups,
          boundary,
          renderers,
          listEmptyComponent,
          pluginFooters,
          viewportRef,
          routeBottomAnchorRequest,
          isAuthoritativeHistoryReady,
          isInitialHistoryLoading,
          revealInitialHistory,
          onInitialHistoryVisibilityChange,
          onNearBottomChange: nearBottom.set,
          onReadingPositionChange: handleReadingPositionChange,
          onNearHistoryStart: loadOlder,
          isLoadingOlderHistory: isLoadingOlder,
          hasOlderHistory: hasOlder,
          olderHistoryProgressKey: progressKey,
          scrollEnabled: streamScrollEnabled,
          listStyle: stylesheet.list,
          baseListContentContainerStyle: isMobile
            ? stylesheet.listContentContainerCompact
            : stylesheet.listContentContainerWide,
          forwardListContentContainerStyle: stylesheet.forwardListContentContainer,
          contentMaxWidth,
          outlineInset,
        })}
      </SideChatSelectionSurface>
    );
    return (
      <ChatFind
        agentId={agentId}
        serverId={resolvedServerId}
        epoch={timelineEpoch}
        rewindSeq={timelineRewindSeq}
        items={findItems}
        viewportRef={viewportRef}
        revealLoadedMessage={revealLoadedMessage}
        visibleMessageIds={mountedMessageIds}
      >
        <ChatMessageActions
          serverId={resolvedServerId}
          agentId={agentId}
          readOnly={Boolean(readOnly)}
        >
          <ToolCallSheetProvider>
            <AssistantSelectionCopySurface style={stylesheet.container}>
              <BotsConversationPersona
                serverId={resolvedServerId}
                workspaceId={context.workspaceId}
                agentId={agentId}
                active={isActive}
                readOnly={readOnly}
              />
              <MessageOuterSpacingProvider disableOuterSpacing>
                <ToolCallExpansionContext.Provider value={toolCallExpansion}>
                  <UserMessageExpansionContext.Provider value={userMessageExpansion}>
                    {streamListNode}
                  </UserMessageExpansionContext.Provider>
                </ToolCallExpansionContext.Provider>
              </MessageOuterSpacingProvider>
              {outlineInset > 0 && chatOutline.prompts.length >= 2 ? (
                <ChatOutlineRail
                  prompts={chatOutline.prompts}
                  activePrompt={chatOutline.activePrompt}
                  onJumpToPrompt={chatOutline.jumpToPrompt}
                />
              ) : null}
              <ScrollToBottomButton
                nearBottom={nearBottom}
                isTimelineDetached={isTimelineDetached}
                bottomOffset={scrollToBottomOffset}
                onPress={scrollToBottom}
              />
            </AssistantSelectionCopySurface>
          </ToolCallSheetProvider>
        </ChatMessageActions>
      </ChatFind>
    );
  },
);

function agentCapabilityFlagsEqual(
  left: AgentCapabilityFlags | undefined,
  right: AgentCapabilityFlags | undefined,
): boolean {
  return AGENT_CAPABILITY_FLAG_KEYS.every((key) => left?.[key] === right?.[key]);
}

function collectAgentProjectPlacementDiffs(
  left: AgentScreenAgent["projectPlacement"],
  right: AgentScreenAgent["projectPlacement"],
): string[] {
  const reasons: string[] = [];
  if (left?.checkout?.cwd !== right?.checkout?.cwd) {
    reasons.push("agent.projectPlacement.checkout.cwd");
  }
  if (left?.checkout?.isGit !== right?.checkout?.isGit) {
    reasons.push("agent.projectPlacement.checkout.isGit");
  }
  if (left?.projectName !== right?.projectName) {
    reasons.push("agent.projectPlacement.projectName");
  }
  if (left?.projectKey !== right?.projectKey) {
    reasons.push("agent.projectPlacement.projectKey");
  }
  return reasons;
}

function collectAgentSetupDiffs(left: AgentScreenAgent, right: AgentScreenAgent): string[] {
  const reasons: string[] = [];
  if (left.provider !== right.provider) reasons.push("agent.provider");
  if (left.currentModeId !== right.currentModeId) reasons.push("agent.currentModeId");
  if (left.model !== right.model) reasons.push("agent.model");
  if (left.thinkingOptionId !== right.thinkingOptionId) {
    reasons.push("agent.thinkingOptionId");
  }
  if (left.runtimeInfo?.modeId !== right.runtimeInfo?.modeId) {
    reasons.push("agent.runtimeInfo.modeId");
  }
  if (left.runtimeInfo?.model !== right.runtimeInfo?.model) {
    reasons.push("agent.runtimeInfo.model");
  }
  if (left.runtimeInfo?.thinkingOptionId !== right.runtimeInfo?.thinkingOptionId) {
    reasons.push("agent.runtimeInfo.thinkingOptionId");
  }
  if (left.options !== right.options) reasons.push("agent.options");
  if (left.controls !== right.controls) reasons.push("agent.controls");
  return reasons;
}

function collectAgentScreenAgentDiffs(left: AgentScreenAgent, right: AgentScreenAgent): string[] {
  const reasons: string[] = [];
  if (left.serverId !== right.serverId) reasons.push("agent.serverId");
  if (left.id !== right.id) reasons.push("agent.id");
  if (left.workspaceId !== right.workspaceId) reasons.push("agent.workspaceId");
  if (left.status !== right.status) reasons.push("agent.status");
  if (left.cwd !== right.cwd) reasons.push("agent.cwd");
  if (!agentCapabilityFlagsEqual(left.capabilities, right.capabilities)) {
    reasons.push("agent.capabilities");
  }
  if (left.lastError !== right.lastError) reasons.push("agent.lastError");
  reasons.push(...collectAgentSetupDiffs(left, right));
  reasons.push(...collectAgentProjectPlacementDiffs(left.projectPlacement, right.projectPlacement));
  return reasons;
}

function bottomAnchorRouteRequestsEqual(
  left: BottomAnchorRouteRequest | null | undefined,
  right: BottomAnchorRouteRequest | null | undefined,
): boolean {
  return (
    left?.agentId === right?.agentId &&
    left?.reason === right?.reason &&
    left?.requestKey === right?.requestKey
  );
}

function historyPaginationPropsEqual(
  left: AgentStreamViewProps["historyPagination"],
  right: AgentStreamViewProps["historyPagination"],
): boolean {
  return (
    left?.hasOlder === right?.hasOlder &&
    left?.isLoadingOlder === right?.isLoadingOlder &&
    left?.progressKey === right?.progressKey &&
    left?.onLoadOlder === right?.onLoadOlder
  );
}

const STREAM_VIEW_SHALLOW_PROPS = [
  "agentId",
  "serverId",
  "workspace",
  "streamItems",
  "streamHead",
  "pendingPermissions",
  "pendingMessageSubmissions",
  "turnPresentation",
  "isAuthoritativeHistoryReady",
  "isInitialHistoryLoading",
  "revealInitialHistory",
  "onInitialHistoryVisibilityChange",
  "bottomOverlayTailClearance",
  "bottomOverlayControlClearance",
  "toast",
  "onOpenWorkspaceFile",
  "onOpenChatHistory",
  "onOpenWorkspaceDirectory",
  "readOnly",
] as const satisfies ReadonlyArray<keyof AgentStreamViewProps>;

function agentStreamViewPropsEqual(
  left: AgentStreamViewProps,
  right: AgentStreamViewProps,
): boolean {
  const reasons: string[] = [];
  for (const prop of STREAM_VIEW_SHALLOW_PROPS) {
    if (left[prop] !== right[prop]) {
      reasons.push(prop);
    }
  }
  reasons.push(...collectAgentScreenAgentDiffs(left.context, right.context));
  if (
    !bottomAnchorRouteRequestsEqual(left.routeBottomAnchorRequest, right.routeBottomAnchorRequest)
  ) {
    reasons.push("routeBottomAnchorRequest");
  }
  if (!historyPaginationPropsEqual(left.historyPagination, right.historyPagination)) {
    reasons.push("historyPagination");
  }
  recordRenderProfileReasons(`AgentStreamView:${right.agentId}`, reasons);
  return reasons.length === 0;
}

/**
 * Lets the host's plugins draw in the stream's Markdown. A read-only stream is a provider
 * subagent's transcript, whose ID names no agent, so its blocks are only in the workspace.
 */
const AgentStreamViewWithPlugins = forwardRef<AgentStreamViewHandle, AgentStreamViewProps>(
  function AgentStreamViewWithPlugins(props, ref) {
    return (
      <PluginMarkdownSurface
        serverId={props.serverId ?? props.context.serverId ?? ""}
        workspaceId={props.context.workspaceId ?? props.workspace?.workspaceId}
        agentId={props.readOnly ? undefined : props.agentId}
      >
        <AgentStreamViewComponent {...props} ref={ref} />
      </PluginMarkdownSurface>
    );
  },
);

export const AgentStreamView = memo(AgentStreamViewWithPlugins, agentStreamViewPropsEqual);
AgentStreamView.displayName = "AgentStreamView";

interface ToolCallSlotProps extends Omit<
  ComponentProps<typeof ToolCall>,
  "onInlineDetailsExpandedChange"
> {
  itemId: string;
  agentId?: string;
  itemTimestampMs?: number;
  onInlineDetailsExpandedChangeByItemId: (itemId: string, expanded: boolean) => void;
}

interface ThoughtSlotProps {
  itemId: string;
  onInlineDetailsExpandedChangeByItemId: (itemId: string, expanded: boolean) => void;
  text: string;
  status: Extract<StreamItem, { kind: "thought" }>["status"];
  isLastInSequence: boolean;
  defaultExpanded: boolean;
  standalone?: boolean;
  maxDetailHeight?: number;
}

// Reasoning text is paced the same way assistant text is; see @/hooks/use-revealed-text.
function ThoughtSlot({
  itemId,
  onInlineDetailsExpandedChangeByItemId,
  text,
  status,
  isLastInSequence,
  defaultExpanded,
  standalone,
  maxDetailHeight,
}: ThoughtSlotProps) {
  const revealedText = useRevealedText(text, status === "ready" ? "complete" : "streaming");
  return (
    <ToolCallSlot
      itemId={itemId}
      onInlineDetailsExpandedChangeByItemId={onInlineDetailsExpandedChangeByItemId}
      toolName="thinking"
      args={revealedText.trimEnd()}
      status={status === "ready" ? "completed" : "executing"}
      isLastInSequence={isLastInSequence}
      defaultExpanded={defaultExpanded}
      standalone={standalone}
      maxDetailHeight={maxDetailHeight}
      forceInline={defaultExpanded}
    />
  );
}

function ToolCallSlot({
  itemId,
  agentId,
  itemTimestampMs,
  onInlineDetailsExpandedChangeByItemId,
  ...rest
}: ToolCallSlotProps) {
  const detail = useNotificationSenderDetail(rest.detail, rest.metadata, rest.serverId);
  const handleExpandedChange = useCallback(
    (expanded: boolean) => onInlineDetailsExpandedChangeByItemId(itemId, expanded),
    [onInlineDetailsExpandedChangeByItemId, itemId],
  );
  const occurrenceContext = useMemo(
    () => ({
      occurrenceKey: agentId ? createAssistantImageOccurrenceKey({ agentId, itemId }) : undefined,
      itemTimestampMs,
    }),
    [agentId, itemId, itemTimestampMs],
  );
  return (
    <MarkdownOccurrenceContext.Provider value={occurrenceContext}>
      <ToolCall
        {...rest}
        detail={detail}
        itemId={itemId}
        onInlineDetailsExpandedChange={handleExpandedChange}
      />
    </MarkdownOccurrenceContext.Provider>
  );
}

const stylesheet = StyleSheet.create((theme) => ({
  container: {
    flex: 1,
    backgroundColor: theme.colors.surface0,
  },
  contentWrapper: {
    width: "100%",
    maxWidth: theme.contentMaxWidth,
    alignSelf: "center",
    paddingHorizontal: theme.spacing[2],
  },
  listContentContainerCompact: {
    paddingVertical: 0,
    flexGrow: 1,
    paddingHorizontal: theme.spacing[3],
  },
  listContentContainerWide: {
    paddingVertical: 0,
    flexGrow: 1,
    paddingHorizontal: theme.spacing[4],
  },
  forwardListContentContainer: {
    paddingTop: theme.spacing[4],
    paddingBottom: theme.spacing[4],
  },
  list: {
    flex: 1,
  },
  streamItemWrapper: {
    width: "100%",
    maxWidth: theme.contentMaxWidth,
    alignSelf: "center",
    paddingHorizontal: theme.spacing[2],
  },
  emptyState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: theme.spacing[12],
  },
  permissionsContainer: {
    gap: theme.spacing[2],
  },
  listHeaderContent: {
    gap: theme.spacing[3],
  },
  syncingIndicator: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    paddingLeft: theme.spacing[2],
  },
  syncingIndicatorText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
  emptyStateText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    textAlign: "center",
  },
  scrollToBottomContainer: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
  },
  scrollToBottomButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: theme.colors.surface2,
    alignItems: "center",
    justifyContent: "center",
    ...theme.shadow.sm,
  },
  scrollToBottomIcon: {
    color: theme.colors.foreground,
  },
}));

interface StreamItemWrapperProps {
  gapBelow: number;
  turnIndent: TurnIndent;
  children: ReactNode;
}

function StreamItemWrapper({ gapBelow, turnIndent, children }: StreamItemWrapperProps) {
  const wrapperStyle = useMemo(
    () => [
      stylesheet.streamItemWrapper,
      { marginBottom: turnIndent === "nested" || turnIndent === "openedHost" ? 0 : gapBelow },
    ],
    [gapBelow, turnIndent],
  );
  const gapStyle = useMemo(() => ({ paddingBottom: gapBelow }), [gapBelow]);
  switch (turnIndent) {
    case "none":
    case "openedHost":
      return (
        <View style={wrapperStyle}>
          {children}
          {turnIndent === "openedHost" ? <IndentRail style={gapStyle} /> : null}
        </View>
      );
    case "nested":
      return (
        <View style={wrapperStyle}>
          <IndentRail style={gapStyle}>{children}</IndentRail>
        </View>
      );
    case "lastNested":
      return (
        <View style={wrapperStyle}>
          <IndentRail>{children}</IndentRail>
        </View>
      );
  }
}
