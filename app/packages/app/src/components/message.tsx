// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { generativeUiToText } from "@getpaseo/protocol/retired-generative-ui";
import { SaveMessageButton } from "@/features/agent-session/bots/bot-extras/save-message";
import { AppearanceText } from "@/appearance/text";
import { useDisclosureHold } from "@/agent-stream/disclosure";
import { MessagePreview, MessageSender } from "@/components/user-message";
import { useStableEvent } from "@/hooks/use-stable-event";
import { isProviderSwitchHandoff } from "@getpaseo/protocol/provider-switch-handoff";
import type { ChatHistoryOpenRequest } from "@/chat-history/model";
import type { WorkspaceFileOpenRequest } from "@/workspace/file-open";
import { AssistantForkMenu, type AssistantForkTarget } from "@/components/assistant-fork-menu";
import { TurnMetricsButton } from "@/components/turn-metrics";
import { CompactMessageAttachments } from "@/components/message-attachments";
import { MarkdownRenderer } from "@/components/markdown/renderer";
import {
  isRewindableMessage,
  RewindMenu,
  useRewindAgentMutation,
  useHostFileRewind,
  type RewindMode,
} from "@/components/rewind";
import { TaskListRow } from "@/components/task-list-row";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isNative, isWeb } from "@/constants/platform";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { usePointerCapabilities } from "@/hooks/pointer-capabilities";
import { useRevealsWithoutHover } from "@/hooks/hover-reveal";
import { useRevealedText, type MarkdownPhase } from "@/hooks/use-revealed-text";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { LabelShimmer, useLabelMeasurements } from "@/components/label-shimmer";
import { buildToolCallPresentation } from "@/tool-calls/presentation";
import type {
  TaskActivity,
  TodoEntry,
  UserMessageImageAttachment,
  UserMessageInlineImageAttachment,
} from "@/types/stream";
import { setAssistantMessageHeight } from "@/utils/assistant-message-height-estimate";
import { isRenderProfileEnabled } from "@/utils/render-profiler";
import { writeMarkdownToRichClipboard } from "@/utils/rich-clipboard";
import { getDefaultMarkdownClipboardEnvironment } from "@/utils/rich-clipboard-default-environment";
import { formatDuration, formatMessageTimestamp } from "@/utils/time";
import { useReplySpeechOptional } from "@/features/voice/reply-speech";
import { useRewindComposerRestore } from "@/components/rewind/composer-restore";
import { parseQuotedMessage } from "@/composer/quote";
import { QuotedParts } from "@/composer/quote-parts";
import { resolveToolCallIcon } from "@/utils/tool-call-icon";
import { useToolCallExpanded } from "@/tool-calls/expansion-context";
import { useTargetAgentTitle } from "@/tool-calls/use-target-agent-title";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { AgentMessage } from "@getpaseo/protocol/agent-message";
import type {
  AgentCapabilityFlags,
  AgentMetric,
  AgentProvider,
  ProviderSwitchContextSummary,
  ToolCallDetail,
  McpToolIdentity,
} from "@getpaseo/protocol/agent-types";
import type { AgentAttachment } from "@getpaseo/protocol/messages";
import { parseTaskModePrompt } from "@getpaseo/client/internal/task-mode";
import ArrowRightLeft from "lucide-react-native/icons/arrow-right-left";
import Check from "lucide-react-native/icons/check";
import CheckSquare from "lucide-react-native/icons/square-check-big";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import CircleDot from "lucide-react-native/icons/circle-dot";
import Copy from "lucide-react-native/icons/copy";
import CornerUpLeft from "lucide-react-native/icons/corner-up-left";
import FileSymlink from "lucide-react-native/icons/file-symlink";
import Info from "lucide-react-native/icons/info";
import MessageSquarePlus from "lucide-react-native/icons/message-square-plus";
import MicVocal from "lucide-react-native/icons/mic-vocal";
import Plus from "lucide-react-native/icons/plus";
import Square from "lucide-react-native/icons/square";
import Volume2 from "lucide-react-native/icons/volume-2";
import Scissors from "lucide-react-native/icons/scissors";
import TriangleAlertIcon from "lucide-react-native/icons/triangle-alert";
import XCircle from "lucide-react-native/icons/circle-x";
import TextQuote from "lucide-react-native/icons/text-quote";
import type { ComponentType, ReactElement, ReactNode } from "react";
import * as React from "react";
import {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { presentNotificationMessage } from "./schedule-receipt-message";
import {
  Pressable,
  StyleProp,
  Text,
  View,
  ViewStyle,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type TextStyle,
} from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { capAssistantMessageForRender, getUtf8ByteLength } from "./assistant-message-render-limit";
import { getTurnDurationLabel } from "./assistant-turn-footer-label";
import { getCompactionMarkerLabel } from "./message-compaction-label";
import { parseGuestEnvelope } from "@/features/conversations/workspace-share/guest-envelope";
import { PlanCard } from "./plan-card";
import { ToolCallDetailsContent } from "./tool-call-details";
import { useToolCallSheet } from "./tool-call-sheet";
export type { InlinePathTarget } from "@/assistant-file-links";
export type { AssistantForkTarget };

interface UserMessageProps {
  /** The timeline item's id, which keeps the message's expanded state. */
  itemId: string;
  sender?: AgentMessage["sender"];
  serverId?: string;
  agentId?: string;
  messageId?: string;
  message: string;
  images?: UserMessageImageAttachment[];
  /** The host's copy of images this device did not attach itself. */
  inlineImages?: UserMessageInlineImageAttachment[];
  attachments?: AgentAttachment[];
  onOpenWorkspaceFile?: (request: WorkspaceFileOpenRequest) => void;
  /** Identity the chat history pill reports for this message. */
  chatHistoryMessageKey?: string;
  onOpenChatHistory?: (request: ChatHistoryOpenRequest) => void;
  timestamp: number;
  onRewindAlternative?: (target: AssistantForkTarget) => Promise<void> | void;
  onAskInSideChat?: () => void;
  onSendToMainChat?: (text: string) => Promise<void> | void;
  sideChatKey?: string;
  capabilities?: AgentCapabilityFlags;
  client?: DaemonClient | null;
  isFirstInGroup?: boolean;
  isLastInGroup?: boolean;
  isPending?: boolean;
  disableOuterSpacing?: boolean;
}

const MessageOuterSpacingContext = createContext(false);

export function MessageOuterSpacingProvider({
  disableOuterSpacing,
  children,
}: {
  disableOuterSpacing: boolean;
  children: ReactNode;
}) {
  return (
    <MessageOuterSpacingContext.Provider value={disableOuterSpacing}>
      {children}
    </MessageOuterSpacingContext.Provider>
  );
}

function useDisableOuterSpacing(disableOuterSpacing: boolean | undefined) {
  const contextValue = useContext(MessageOuterSpacingContext);
  return disableOuterSpacing ?? contextValue;
}

const ThemedMicVocal = withUnistyles(MicVocal);
const ThemedFileSymlinkIcon = withUnistyles(FileSymlink);
const ThemedTriangleAlertIcon = withUnistyles(TriangleAlertIcon);
const ThemedChevronRightIcon = withUnistyles(ChevronRight);
const ThemedChevronDownIcon = withUnistyles(ChevronDown);
const ThemedNotificationInfo = withUnistyles(Info);
const ThemedNotificationWarning = withUnistyles(TriangleAlertIcon);
const ThemedNotificationError = withUnistyles(XCircle);

const foregroundColorMapping = (theme: Theme) => ({ color: theme.colors.foreground });
const foregroundMutedColorMapping = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
});
const mutedForegroundColorMapping = (theme: Theme) => ({
  color: theme.colors.mutedForeground,
});
const destructiveColorMapping = (theme: Theme) => ({ color: theme.colors.destructive });
const infoColorMapping = (theme: Theme) => ({ color: theme.colors.palette.blue[300] });
const warningColorMapping = (theme: Theme) => ({ color: theme.colors.palette.amber[500] });
const SCROLL_EDGE_EPSILON = 0.5;

// Font size for stream metadata (timestamps, durations, live elapsed timer).
// Lives between theme.fontSize.sm (12) and theme.fontSize.base (14); no token.
export const STREAM_METADATA_FONT_SIZE = 13;
type ScrollAxis = "x" | "y";

function getWheelEventElementTarget(event: WheelEvent, fallback: HTMLElement): HTMLElement {
  const { target } = event;
  if (target instanceof HTMLElement) {
    return target;
  }
  if (target instanceof Node && target.parentElement) {
    return target.parentElement;
  }
  return fallback;
}

function canElementScrollInDirection(
  element: HTMLElement,
  axis: ScrollAxis,
  delta: number,
): boolean {
  if (delta === 0) {
    return false;
  }

  const computedStyle = window.getComputedStyle(element);
  const overflow = axis === "x" ? computedStyle.overflowX : computedStyle.overflowY;
  const isScrollableOverflow =
    overflow === "auto" || overflow === "scroll" || overflow === "overlay";
  if (!isScrollableOverflow) {
    return false;
  }

  const scrollPosition = axis === "x" ? element.scrollLeft : element.scrollTop;
  const scrollSize =
    axis === "x"
      ? element.scrollWidth - element.clientWidth
      : element.scrollHeight - element.clientHeight;
  if (scrollSize <= SCROLL_EDGE_EPSILON) {
    return false;
  }

  if (delta > 0) {
    return scrollPosition < scrollSize - SCROLL_EDGE_EPSILON;
  }
  return scrollPosition > SCROLL_EDGE_EPSILON;
}

function canScrollInsideDetailFromTarget(
  detailRoot: HTMLElement,
  startElement: HTMLElement,
  axis: ScrollAxis,
  delta: number,
): boolean {
  if (delta === 0) {
    return false;
  }

  let current: HTMLElement | null = startElement;
  while (current) {
    if (canElementScrollInDirection(current, axis, delta)) {
      return true;
    }
    if (current === detailRoot) {
      break;
    }
    current = current.parentElement;
  }
  return false;
}

function shouldStopDetailWheelPropagation(detailRoot: HTMLElement, event: WheelEvent): boolean {
  const startElement = getWheelEventElementTarget(event, detailRoot);
  const verticalDelta = event.deltaY;
  let horizontalDelta: number;
  if (event.deltaX !== 0) horizontalDelta = event.deltaX;
  else if (event.shiftKey) horizontalDelta = event.deltaY;
  else horizontalDelta = 0;

  const hasVerticalIntent = Math.abs(verticalDelta) > SCROLL_EDGE_EPSILON;
  const hasHorizontalIntent = Math.abs(horizontalDelta) > SCROLL_EDGE_EPSILON;
  if (!hasVerticalIntent && !hasHorizontalIntent) {
    return false;
  }

  const canScrollVertically = hasVerticalIntent
    ? canScrollInsideDetailFromTarget(detailRoot, startElement, "y", verticalDelta)
    : false;
  const canScrollHorizontally = hasHorizontalIntent
    ? canScrollInsideDetailFromTarget(detailRoot, startElement, "x", horizontalDelta)
    : false;

  if (hasVerticalIntent && hasHorizontalIntent) {
    const isVerticalDominant = Math.abs(verticalDelta) >= Math.abs(horizontalDelta);
    return isVerticalDominant
      ? canScrollVertically || canScrollHorizontally
      : canScrollHorizontally || canScrollVertically;
  }

  if (hasVerticalIntent) {
    return canScrollVertically;
  }
  return canScrollHorizontally;
}

function useGuestMessage(message: string): {
  guestSender: string | undefined;
  shownMessage: string;
} {
  const guest = useMemo(() => parseGuestEnvelope(message), [message]);
  return { guestSender: guest?.sender, shownMessage: guest?.text ?? message };
}

function GuestName({ sender }: { sender: string | undefined }) {
  if (!sender) return null;
  return (
    <Text style={userMessageStylesheet.guestName} testID="user-message-guest-name">
      {sender}
    </Text>
  );
}

const userMessageStylesheet = StyleSheet.create((theme) => ({
  guestName: {
    alignSelf: "flex-end",
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    marginBottom: theme.spacing[1],
  },
  container: {
    flexDirection: "row",
    justifyContent: "flex-end",
    ...(isWeb ? { userSelect: "text" as const } : {}),
  },
  content: {
    alignItems: "flex-end",
    maxWidth: "100%",
    cursor: "auto",
  },
  containerSpacing: {
    marginBottom: theme.spacing[1],
  },
  containerFirstInGroup: {
    marginTop: theme.spacing[4],
  },
  containerLastInGroup: {
    marginBottom: theme.spacing[4],
  },
  bubble: {
    backgroundColor: theme.colors.surface3,
    borderRadius: theme.borderRadius["2xl"],
    borderTopRightRadius: theme.borderRadius.sm,
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[4],
    minWidth: 0,
    flexShrink: 1,
  },
  // Measures the room a bubble's attachment line may take, which the bubble itself cannot say
  // because it hugs the line.
  attachmentLineRuler: {
    position: "absolute",
    left: theme.spacing[4],
    right: theme.spacing[4],
    height: 0,
  },
  text: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.content,
    ...(isWeb
      ? {
          lineHeight: Math.round(theme.fontSize.content * 1.4),
          overflowWrap: "anywhere" as const,
        }
      : {}),
  },
  attachmentPreviewContainer: {
    flexDirection: "row",
  },
  imagePreviewSpacing: {
    marginBottom: theme.spacing[2],
  },
  copyButton: {
    alignSelf: "center",
    padding: theme.spacing[1],
    paddingTop: theme.spacing[1],
    marginTop: 0,
    marginRight: -theme.spacing[1],
  },
  trailingRow: {
    alignSelf: "flex-end",
    flexDirection: "row",
    alignItems: "center",
    height: 24,
    gap: theme.spacing[2],
    marginTop: theme.spacing[2],
  },
  trailingRowHidden: {
    opacity: 0,
  },
  trailingRowVisible: {
    opacity: 1,
  },
  timestampText: {
    color: theme.colors.foregroundMuted,
    fontSize: STREAM_METADATA_FONT_SIZE,
  },
}));

const MESSAGE_TEXT_DATASET = { messageText: "true" };
const NO_INLINE_IMAGES: UserMessageInlineImageAttachment[] = [];

interface UserMessageAttachmentsProps extends Pick<
  UserMessageProps,
  "serverId" | "chatHistoryMessageKey" | "onOpenChatHistory" | "onOpenWorkspaceFile" | "client"
> {
  images: UserMessageImageAttachment[];
  inlineImages: UserMessageInlineImageAttachment[];
  attachments: AgentAttachment[];
  hasText: boolean;
  /** The room the line has inside the bubble; null until the message has been laid out. */
  availableWidth: number | null;
}

/** What a user message carries: one line of chips, or a summary when they would not fit. */
function UserMessageAttachments({ hasText, ...props }: UserMessageAttachmentsProps) {
  const style = useAttachmentPreviewStyle(hasText);
  if (
    props.images.length === 0 &&
    props.inlineImages.length === 0 &&
    props.attachments.length === 0
  ) {
    return null;
  }
  return (
    <View style={style}>
      <CompactMessageAttachments {...props} />
    </View>
  );
}

function useAttachmentPreviewStyle(hasText: boolean) {
  return useMemo(
    () => [
      userMessageStylesheet.attachmentPreviewContainer,
      hasText ? userMessageStylesheet.imagePreviewSpacing : undefined,
    ],
    [hasText],
  );
}

function UserMessageTrailingRow({
  trailingRowStyle,
  showTrailingRow,
  formattedTimestamp,
  capabilities,
  providerRestore,
  messageId,
  hasText,
  serverId,
  agentId,
  rewoundText,
  rewindMutation,
  onRewind,
  onRewindAlternative,
  getQuoteContent,
  getMessageContent,
  onAskInSideChat,
  onSendToMainChat,
  copyAccessibilityLabel,
}: {
  trailingRowStyle: StyleProp<ViewStyle>;
  showTrailingRow: boolean;
  formattedTimestamp: string;
  capabilities?: AgentCapabilityFlags | null;
  providerRestore: boolean;
  messageId?: string;
  hasText: boolean;
  serverId?: string;
  agentId?: string;
  rewoundText: string;
  rewindMutation: ReturnType<typeof useRewindAgentMutation>;
  onRewind: (input: {
    mode: RewindMode;
    rewoundText: string;
    reviewToken?: string;
    providerRestore?: boolean;
  }) => Promise<void>;
  onRewindAlternative?: (target: AssistantForkTarget) => Promise<void> | void;
  getQuoteContent: () => string;
  getMessageContent: () => string;
  onAskInSideChat?: () => void;
  onSendToMainChat?: (text: string) => Promise<void> | void;
  copyAccessibilityLabel: string;
}) {
  return (
    <View
      style={trailingRowStyle}
      pointerEvents={showTrailingRow ? "auto" : "none"}
      testID="user-message-trailing-row"
    >
      <Text style={userMessageStylesheet.timestampText} testID="user-message-timestamp">
        {formattedTimestamp}
      </Text>
      {capabilities && isRewindableMessage(messageId, true) ? (
        <RewindMenu
          capabilities={capabilities}
          providerRestore={providerRestore}
          workflowIdentity={
            serverId && agentId && messageId ? { serverId, agentId, messageId } : undefined
          }
          isPending={rewindMutation.isPending}
          rewoundText={rewoundText}
          onRewind={onRewind}
          targetKey={JSON.stringify([serverId, agentId, messageId])}
          onPreview={rewindMutation.previewRewind}
          onAlternative={onRewindAlternative}
        />
      ) : null}
      {hasText ? (
        <>
          <QuoteButton
            getContent={getQuoteContent}
            containerStyle={userMessageStylesheet.copyButton}
          />
          {onAskInSideChat ? (
            <SideChatButton
              onPress={onAskInSideChat}
              containerStyle={userMessageStylesheet.copyButton}
              testID="user-message-side-chat"
            />
          ) : null}
          {onSendToMainChat ? (
            <SendToMainChatButton
              getContent={getQuoteContent}
              onSend={onSendToMainChat}
              containerStyle={userMessageStylesheet.copyButton}
              testID="user-message-send-to-main"
            />
          ) : null}
          <TurnCopyButton
            getContent={getMessageContent}
            containerStyle={userMessageStylesheet.copyButton}
            accessibilityLabel={copyAccessibilityLabel}
          />
          <SaveMessageButton
            messageId={messageId}
            role="you"
            getContent={getMessageContent}
            containerStyle={userMessageStylesheet.copyButton}
          />
        </>
      ) : null}
    </View>
  );
}

/** What a sent message shows: its text, quotes and attachments without host-only guidance. */
function useUserMessageContent({
  message,
  images,
  inlineImages,
  storedAttachments,
}: {
  message: string;
  images: NonNullable<UserMessageProps["images"]>;
  inlineImages: NonNullable<UserMessageProps["inlineImages"]>;
  storedAttachments: NonNullable<UserMessageProps["attachments"]>;
}) {
  // Strip exact generated guidance from saved history; no mode indicator is shown.
  // COMPAT(taskMode): older messages carry task-mode guidance until 2027-03-25.
  const taskPrompt = useMemo(() => parseTaskModePrompt(message), [message]);
  const quoted = useMemo(() => parseQuotedMessage(taskPrompt.text), [taskPrompt.text]);
  const bodyText = quoted ? quoted.message : taskPrompt.text;
  const hasText = taskPrompt.text.trim().length > 0;
  const hasQuoted = Boolean(quoted && quoted.parts.length > 0);
  // Chats switched before the host stopped storing the handoff still carry it on a message.
  const attachments = storedAttachments.filter((entry) => !isProviderSwitchHandoff(entry));
  // The host's copy of the pictures stands in only when this device has none of its own.
  const hostImages = images.length > 0 ? NO_INLINE_IMAGES : inlineImages;
  const hasAttachments = images.length > 0 || hostImages.length > 0 || attachments.length > 0;
  return {
    taskPrompt,
    quoted,
    bodyText,
    hasText,
    hasQuoted,
    attachments,
    hostImages,
    hasAttachments,
    hasContent: hasText || hasAttachments,
  };
}

export const UserMessage = memo(function UserMessage({
  itemId,
  sender,
  serverId,
  agentId,
  messageId,
  message,
  images = [],
  inlineImages = [],
  attachments: storedAttachments = [],
  onOpenWorkspaceFile,
  chatHistoryMessageKey,
  onOpenChatHistory,
  timestamp,
  capabilities,
  onRewindAlternative,
  onAskInSideChat,
  onSendToMainChat,
  sideChatKey,
  client,
  isFirstInGroup = true,
  isLastInGroup = true,
  isPending = false,
  disableOuterSpacing,
}: UserMessageProps) {
  const revealsWithoutHover = useRevealsWithoutHover();
  const { t } = useTranslation();
  const [isHovered, setIsHovered] = useState(false);
  const resolvedDisableOuterSpacing = useDisableOuterSpacing(disableOuterSpacing);
  // A guest's message reaches the agent wrapped; the owner sees the guest's name and own words.
  const { guestSender, shownMessage } = useGuestMessage(message);
  const {
    taskPrompt,
    quoted,
    bodyText,
    hasText,
    hasQuoted,
    attachments,
    hostImages,
    hasAttachments,
    hasContent,
  } = useUserMessageContent({ message: shownMessage, images, inlineImages, storedAttachments });
  const [attachmentLineWidth, setAttachmentLineWidth] = useState<number | null>(null);
  const handleColumnLayout = useCallback((event: LayoutChangeEvent) => {
    setAttachmentLineWidth(event.nativeEvent.layout.width);
  }, []);
  const showTrailingRow =
    !isPending && (hasContent || hasQuoted) && (revealsWithoutHover || isHovered);
  // Zero means the time is not known, as in another computer's shared chat.
  const formattedTimestamp = useMemo(
    () => (timestamp > 0 ? formatMessageTimestamp(new Date(timestamp)) : ""),
    [timestamp],
  );
  const rewindMutation = useRewindAgentMutation({
    serverId,
    agentId,
    client,
    messageId,
    images,
    inlineImages,
    attachments,
  });
  const fileRewind = useHostFileRewind(serverId, capabilities);

  const handlePointerEnter = useCallback(() => setIsHovered(true), []);
  const handlePointerLeave = useCallback(() => setIsHovered(false), []);
  const getMessageContent = useCallback(() => shownMessage, [shownMessage]);
  const getQuoteContent = useCallback(() => taskPrompt.text, [taskPrompt]);
  const handleRewind = useCallback(
    (input: {
      mode: RewindMode;
      rewoundText: string;
      reviewToken?: string;
      providerRestore?: boolean;
    }) => {
      return rewindMutation.rewindAgent(input);
    },
    [rewindMutation],
  );
  const textDataSet = useMemo(
    () => (sideChatKey ? { ...MESSAGE_TEXT_DATASET, sideChatKey } : MESSAGE_TEXT_DATASET),
    [sideChatKey],
  );

  const containerStyle = useMemo(
    () => [
      userMessageStylesheet.container,
      !resolvedDisableOuterSpacing && [
        isFirstInGroup ? userMessageStylesheet.containerFirstInGroup : null,
        isLastInGroup ? userMessageStylesheet.containerLastInGroup : null,
        !isFirstInGroup || !isLastInGroup ? userMessageStylesheet.containerSpacing : null,
      ],
    ],
    [resolvedDisableOuterSpacing, isFirstInGroup, isLastInGroup],
  );
  const trailingRowStyle = useMemo(
    () => [
      userMessageStylesheet.trailingRow,
      showTrailingRow
        ? userMessageStylesheet.trailingRowVisible
        : userMessageStylesheet.trailingRowHidden,
    ],
    [showTrailingRow],
  );

  return (
    <View
      style={containerStyle}
      testID="user-message"
      aria-busy={isPending}
      // The trailing actions are part of this message, so the pointer moving onto them must not
      // count as leaving it. Otherwise the row hides and the actions become unreachable.
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
    >
      <View style={userMessageStylesheet.content}>
        {sender ? <MessageSender sender={sender} serverId={serverId} /> : null}
        <GuestName sender={guestSender} />
        <View style={userMessageStylesheet.bubble}>
          <MessagePreview itemId={itemId}>
            <UserMessageAttachments
              images={images}
              inlineImages={hostImages}
              attachments={attachments}
              hasText={hasText}
              client={client}
              serverId={serverId}
              chatHistoryMessageKey={chatHistoryMessageKey}
              onOpenChatHistory={onOpenChatHistory}
              onOpenWorkspaceFile={onOpenWorkspaceFile}
              availableWidth={attachmentLineWidth}
            />
            {hasQuoted && quoted ? <QuotedParts parts={quoted.parts} /> : null}
            {hasText && bodyText.trim().length > 0 ? (
              <AppearanceText selectable style={userMessageStylesheet.text} dataSet={textDataSet}>
                {bodyText}
              </AppearanceText>
            ) : null}
          </MessagePreview>
        </View>
        {hasContent ? (
          <UserMessageTrailingRow
            trailingRowStyle={trailingRowStyle}
            showTrailingRow={showTrailingRow}
            formattedTimestamp={formattedTimestamp}
            capabilities={fileRewind.capabilities}
            providerRestore={fileRewind.providerRestore}
            messageId={messageId}
            hasText={hasText}
            serverId={serverId}
            agentId={agentId}
            rewoundText={taskPrompt.text}
            rewindMutation={rewindMutation}
            onRewind={handleRewind}
            onRewindAlternative={onRewindAlternative}
            getQuoteContent={getQuoteContent}
            getMessageContent={getMessageContent}
            onAskInSideChat={onAskInSideChat}
            onSendToMainChat={onSendToMainChat}
            copyAccessibilityLabel={t("message.actions.copyMessage")}
          />
        ) : null}
      </View>
      {hasAttachments ? (
        <View
          style={userMessageStylesheet.attachmentLineRuler}
          onLayout={handleColumnLayout}
          pointerEvents="none"
        />
      ) : null}
    </View>
  );
});

interface AssistantTurnFooterProps {
  getContent?: () => string;
  /** Stable id for reading this turn aloud; the speaker button is offered only with it. */
  speechId?: string;
  completedAt?: Date;
  durationMs?: number | null;
  onFork?: (target: AssistantForkTarget) => Promise<void> | void;
  onSideChat?: () => Promise<void> | void;
  onSendToMainChat?: (text: string) => Promise<void> | void;
  /** What the provider reported about the turn. Without any, the footer has no stats button. */
  metrics?: AgentMetric[];
}

const assistantTurnFooterStylesheet = StyleSheet.create((theme) => ({
  container: {
    flex: 1,
    minWidth: 0,
    minHeight: 24,
    flexDirection: "row",
    alignItems: "flex-start",
    // In a narrow column the timing label takes its own line under the actions.
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  actions: {
    height: 24,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  copyButton: {
    alignSelf: "center",
    padding: theme.spacing[1],
    paddingTop: theme.spacing[1],
    marginTop: 0,
    marginLeft: -theme.spacing[1],
  },
  labelButton: {
    flex: 1,
    minHeight: 24,
    flexDirection: "row",
    alignItems: "center",
    // Below this the actions have squeezed the label away.
    minWidth: 64,
  },
  label: {
    width: "100%",
    flexShrink: 0,
    color: theme.colors.foregroundMuted,
    fontSize: STREAM_METADATA_FONT_SIZE,
    // React Native Web preserves trailing spaces at line wraps by default.
    ...(isWeb ? { whiteSpace: "normal" } : {}),
  },
  overlappingLabel: {
    marginLeft: "-100%",
  },
  hiddenLabel: {
    opacity: 0,
  },
}));

const TIMESTAMP_REVEAL_MS = 3000;

function AssistantTurnFooterActions({
  getContent,
  speechId,
  speakContent,
  replySpeech,
  onFork,
  onSideChat,
  onSendToMainChat,
  metrics,
}: {
  getContent?: () => string;
  speechId?: string;
  speakContent?: () => string;
  replySpeech: ReturnType<typeof useReplySpeechOptional>;
  onFork?: (target: AssistantForkTarget) => Promise<void> | void;
  onSideChat?: () => Promise<void> | void;
  onSendToMainChat?: (text: string) => Promise<void> | void;
  metrics?: AgentMetric[];
}) {
  const hasMetrics = metrics !== undefined && metrics.length > 0;
  if (!getContent && !onFork && !onSideChat && !(getContent && onSendToMainChat) && !hasMetrics) {
    return null;
  }
  return (
    <View style={assistantTurnFooterStylesheet.actions}>
      {getContent ? (
        <TurnCopyButton
          getContent={getContent}
          containerStyle={assistantTurnFooterStylesheet.copyButton}
        />
      ) : null}
      {getContent ? (
        <QuoteButton
          getContent={getContent}
          containerStyle={assistantTurnFooterStylesheet.copyButton}
        />
      ) : null}
      {speechId && speakContent && replySpeech ? (
        <ReplySpeakerButton
          speaking={replySpeech.speakingId === speechId}
          id={speechId}
          getText={speakContent}
          toggle={replySpeech.toggle}
          containerStyle={assistantTurnFooterStylesheet.copyButton}
        />
      ) : null}
      {onFork ? <AssistantForkMenu onFork={onFork} /> : null}
      {onSideChat ? (
        <SideChatButton
          onPress={onSideChat}
          containerStyle={assistantTurnFooterStylesheet.copyButton}
          testID="assistant-turn-side-chat"
        />
      ) : null}
      {getContent && onSendToMainChat ? (
        <SendToMainChatButton
          getContent={getContent}
          onSend={onSendToMainChat}
          containerStyle={assistantTurnFooterStylesheet.copyButton}
          testID="assistant-turn-send-to-main"
        />
      ) : null}
      {hasMetrics ? <TurnMetricsButton metrics={metrics} /> : null}
    </View>
  );
}

/**
 * Footer rendered next to the copy button at the end of an assistant turn.
 * Shows the turn duration and swaps to the end timestamp when both are known.
 * A turn without a visible start shows its end timestamp directly.
 */
export const AssistantTurnFooter = memo(function AssistantTurnFooter({
  getContent,
  speechId,
  completedAt,
  durationMs,
  onFork,
  onSideChat,
  onSendToMainChat,
  metrics,
}: AssistantTurnFooterProps) {
  const { t } = useTranslation();
  const { finePointer } = usePointerCapabilities();
  const [hovered, setHovered] = useState(false);
  const [pressedReveal, setPressedReveal] = useState(false);
  const revealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (revealTimerRef.current) {
        clearTimeout(revealTimerRef.current);
        revealTimerRef.current = null;
      }
    };
  }, []);

  const durationLabel = useMemo(
    () =>
      durationMs !== undefined && durationMs !== null ? getTurnDurationLabel(durationMs, t) : "",
    [durationMs, t],
  );
  const timestampLabel = useMemo(
    () => (completedAt ? formatMessageTimestamp(completedAt) : ""),
    [completedAt],
  );

  const primaryLabel = durationLabel || timestampLabel;
  const canSwap = Boolean(durationLabel && timestampLabel);
  const showTimestamp = canSwap && (finePointer ? hovered : pressedReveal);

  const handleHoverIn = useCallback(() => setHovered(true), []);
  const handleHoverOut = useCallback(() => setHovered(false), []);
  const handlePress = useCallback(() => {
    if (finePointer || !canSwap) return;
    if (revealTimerRef.current) {
      clearTimeout(revealTimerRef.current);
    }
    setPressedReveal((prev) => !prev);
    revealTimerRef.current = setTimeout(() => {
      setPressedReveal(false);
      revealTimerRef.current = null;
    }, TIMESTAMP_REVEAL_MS);
  }, [canSwap, finePointer]);
  const handleFork = useCallback(
    (target: AssistantForkTarget) => {
      return onFork?.(target);
    },
    [onFork],
  );
  const replySpeech = useReplySpeechOptional();
  const speakContent = useMemo(
    () => (speechId && getContent && replySpeech ? getContent : undefined),
    [speechId, getContent, replySpeech],
  );

  return (
    <View style={assistantTurnFooterStylesheet.container}>
      <AssistantTurnFooterActions
        getContent={getContent}
        speechId={speechId}
        speakContent={speakContent}
        replySpeech={replySpeech}
        onFork={onFork ? handleFork : undefined}
        onSideChat={onSideChat}
        onSendToMainChat={onSendToMainChat}
        metrics={metrics}
      />
      {primaryLabel ? (
        <Pressable
          style={assistantTurnFooterStylesheet.labelButton}
          onPress={handlePress}
          onHoverIn={handleHoverIn}
          onHoverOut={handleHoverOut}
          accessibilityRole={canSwap ? "button" : undefined}
          accessibilityLabel={canSwap ? `${durationLabel}, ended ${timestampLabel}` : primaryLabel}
        >
          {/* Both labels participate in layout at the available width. Overlapping their
              columns reserves the taller wrapped height without measuring text or characters. */}
          <Text
            testID={!showTimestamp ? "turn-footer-timing-label" : undefined}
            aria-hidden={showTimestamp}
            style={[
              assistantTurnFooterStylesheet.label,
              showTimestamp && assistantTurnFooterStylesheet.hiddenLabel,
            ]}
          >
            {primaryLabel}
          </Text>
          {canSwap ? (
            <Text
              testID={showTimestamp ? "turn-footer-timing-label" : undefined}
              aria-hidden={!showTimestamp}
              style={[
                assistantTurnFooterStylesheet.label,
                assistantTurnFooterStylesheet.overlappingLabel,
                !showTimestamp && assistantTurnFooterStylesheet.hiddenLabel,
              ]}
            >
              {timestampLabel}
            </Text>
          ) : null}
        </Pressable>
      ) : null}
    </View>
  );
});

interface LiveElapsedProps {
  startedAt: Date;
  active?: boolean;
  style?: StyleProp<TextStyle>;
  testID?: string;
}

/**
 * Ticks every second to render an elapsed duration. Isolated from parents so
 * only this component re-renders on each tick.
 */
export const LiveElapsed = memo(function LiveElapsed({
  startedAt,
  active = true,
  style,
  testID,
}: LiveElapsedProps) {
  const startedAtMs = startedAt.getTime();
  const [elapsedMs, setElapsedMs] = useState(() => Math.max(0, Date.now() - startedAtMs));
  const visibleElapsedMs = active ? Math.max(0, Date.now() - startedAtMs) : elapsedMs;

  useEffect(() => {
    if (!active) {
      return;
    }
    setElapsedMs(Math.max(0, Date.now() - startedAtMs));
    const handle = setInterval(() => {
      setElapsedMs(Math.max(0, Date.now() - startedAtMs));
    }, 1000);
    return () => clearInterval(handle);
  }, [active, startedAtMs]);

  return (
    <Text style={style} testID={testID}>
      {formatDuration(visibleElapsedMs)}
    </Text>
  );
});

interface AssistantMessageProps {
  /** Text from another computer's chat: web links only, and no image loads by itself. */
  untrusted?: boolean;
  renderFullContent?: boolean;
  occurrenceKey: string;
  sideChatKey?: string;
  message: string;
  timestamp: number;
  workspaceRoot?: string;
  serverId?: string;
  client?: DaemonClient | null;
  spacing?: "default" | "compactTop" | "compactBottom" | "compactBoth";
  phase: MarkdownPhase;
}

export const assistantMessageStylesheet = StyleSheet.create((theme) => ({
  container: {
    paddingVertical: theme.spacing[3],
    ...(isWeb ? { userSelect: "text" as const } : {}),
  },
  containerCompactTop: {
    paddingTop: 0,
  },
  containerCompactBottom: {
    paddingBottom: 0,
  },
  cappedNotice: {
    marginTop: theme.spacing[3],
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontStyle: "italic",
    color: theme.colors.foregroundMuted,
  },
  imageFrame: {
    width: "100%",
    minHeight: 160,
    marginHorizontal: -theme.spacing[1],
  },
  imageSurface: {
    width: "100%",
    overflow: "hidden",
    position: "relative",
  },
  image: {
    width: "100%",
    height: "100%",
  },
  imageLoadingOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  imageState: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[6],
    gap: theme.spacing[2],
  },
  imageErrorText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    textAlign: "center",
  },
}));

const turnCopyButtonStylesheet = StyleSheet.create((theme) => ({
  tooltipText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  container: {
    alignSelf: "flex-start",
    padding: theme.spacing[2],
    paddingTop: 0,
    marginTop: theme.spacing[2],
  },
  iconColor: {
    color: theme.colors.foregroundMuted,
  },
  iconHoveredColor: {
    color: theme.colors.foreground,
  },
}));

interface TurnCopyButtonProps {
  getContent: () => string;
  containerStyle?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  copiedAccessibilityLabel?: string;
}

function TurnActionTooltip({ label, children }: { label: string; children: ReactElement }) {
  return (
    <Tooltip delayDuration={250} enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="top" align="center" offset={8}>
        <Text style={turnCopyButtonStylesheet.tooltipText}>{label}</Text>
      </TooltipContent>
    </Tooltip>
  );
}

export const SideChatButton = memo(function SideChatButton({
  onPress,
  containerStyle,
  testID = "message-side-chat",
}: {
  onPress: () => Promise<void> | void;
  containerStyle?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { t } = useTranslation();
  const pressableStyle = useMemo(
    () => [turnCopyButtonStylesheet.container, containerStyle],
    [containerStyle],
  );
  const label = t("sideChat.askAction");
  const handlePress = useCallback(() => {
    void onPress();
  }, [onPress]);
  return (
    <TurnActionTooltip label={label}>
      <Pressable
        testID={testID}
        hitSlop={8}
        onPress={handlePress}
        style={pressableStyle}
        accessibilityRole="button"
        accessibilityLabel={label}
      >
        <MessageSquarePlus size={ICON_SIZE.sm} color={turnCopyButtonStylesheet.iconColor.color} />
      </Pressable>
    </TurnActionTooltip>
  );
});

export const SendToMainChatButton = memo(function SendToMainChatButton({
  getContent,
  onSend,
  containerStyle,
  testID = "message-send-to-main",
}: {
  getContent: () => string;
  onSend: (text: string) => Promise<void> | void;
  containerStyle?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { t } = useTranslation();
  const pressableStyle = useMemo(
    () => [turnCopyButtonStylesheet.container, containerStyle],
    [containerStyle],
  );
  const label = t("sideChat.sendToMain");
  const handlePress = useCallback(() => {
    const content = getContent().trim();
    if (content.length === 0) return;
    void onSend(content);
  }, [getContent, onSend]);
  return (
    <TurnActionTooltip label={label}>
      <Pressable
        testID={testID}
        hitSlop={8}
        onPress={handlePress}
        style={pressableStyle}
        accessibilityRole="button"
        accessibilityLabel={label}
      >
        <CornerUpLeft size={ICON_SIZE.sm} color={turnCopyButtonStylesheet.iconColor.color} />
      </Pressable>
    </TurnActionTooltip>
  );
});

function QuoteButton({
  getContent,
  containerStyle,
}: {
  getContent(): string;
  containerStyle?: StyleProp<ViewStyle>;
}) {
  const { t } = useTranslation();
  const quoteMessage = useRewindComposerRestore()?.quoteMessage;
  const onPress = useCallback(() => quoteMessage?.(getContent()), [quoteMessage, getContent]);
  const pressableStyle = useMemo(
    () => [turnCopyButtonStylesheet.container, containerStyle],
    [containerStyle],
  );
  if (!quoteMessage) return null;
  const label = t("phone.quote");
  return (
    <TurnActionTooltip label={label}>
      <Pressable
        testID="message-quote"
        hitSlop={8}
        onPress={onPress}
        style={pressableStyle}
        accessibilityRole="button"
        accessibilityLabel={label}
      >
        <TextQuote size={ICON_SIZE.sm} color={turnCopyButtonStylesheet.iconColor.color} />
      </Pressable>
    </TurnActionTooltip>
  );
}

function ReplySpeakerButton({
  speaking,
  id,
  getText,
  toggle,
  containerStyle,
}: {
  speaking: boolean;
  id: string;
  getText(): string;
  toggle(id: string, text: string): void;
  containerStyle?: StyleProp<ViewStyle>;
}) {
  const { t } = useTranslation();
  const onPress = useCallback(() => toggle(id, getText()), [toggle, id, getText]);
  const pressableStyle = useMemo(
    () => [turnCopyButtonStylesheet.container, containerStyle],
    [containerStyle],
  );
  const label = speaking ? t("Stop reading aloud") : t("Read reply aloud");
  return (
    <TurnActionTooltip label={label}>
      <Pressable
        testID="assistant-message-speak"
        hitSlop={8}
        onPress={onPress}
        style={pressableStyle}
        accessibilityRole="button"
        accessibilityLabel={label}
      >
        {speaking ? (
          <Square size={ICON_SIZE.sm} color={turnCopyButtonStylesheet.iconColor.color} />
        ) : (
          <Volume2 size={ICON_SIZE.sm} color={turnCopyButtonStylesheet.iconColor.color} />
        )}
      </Pressable>
    </TurnActionTooltip>
  );
}

export const TurnCopyButton = memo(function TurnCopyButton({
  getContent,
  containerStyle,
  accessibilityLabel,
  copiedAccessibilityLabel,
}: TurnCopyButtonProps) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const copyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleCopy = useCallback(async () => {
    const content = getContent();
    if (!content) {
      return;
    }

    await writeMarkdownToRichClipboard(content, getDefaultMarkdownClipboardEnvironment());
    setCopied(true);

    if (copyTimeoutRef.current) {
      clearTimeout(copyTimeoutRef.current);
    }

    copyTimeoutRef.current = setTimeout(() => {
      setCopied(false);
      copyTimeoutRef.current = null;
    }, 1500);
  }, [getContent]);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current) {
        clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  const pressableStyle = useMemo(
    () => [turnCopyButtonStylesheet.container, containerStyle],
    [containerStyle],
  );

  const copyLabel = copied
    ? (copiedAccessibilityLabel ?? t("message.actions.copied"))
    : (accessibilityLabel ?? t("message.actions.copyTurn"));
  return (
    <TurnActionTooltip label={copyLabel}>
      <Pressable
        onPress={handleCopy}
        style={pressableStyle}
        accessibilityRole="button"
        accessibilityLabel={
          copied
            ? (copiedAccessibilityLabel ?? t("message.actions.copied"))
            : (accessibilityLabel ?? t("message.actions.copyTurn"))
        }
      >
        {({ hovered }) => {
          const iconColor = hovered
            ? turnCopyButtonStylesheet.iconHoveredColor.color
            : turnCopyButtonStylesheet.iconColor.color;
          return copied ? (
            <Check size={ICON_SIZE.sm} color={iconColor} />
          ) : (
            <Copy size={ICON_SIZE.sm} color={iconColor} />
          );
        }}
      </Pressable>
    </TurnActionTooltip>
  );
});

const expandableBadgeStylesheet = StyleSheet.create((theme) => ({
  container: {
    marginHorizontal: -13,
  },
  containerSpacing: {
    marginBottom: theme.spacing[1],
  },
  containerLastInSequence: {
    marginBottom: theme.spacing[4],
  },
  pressable: {
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: "transparent",
    overflow: "hidden",
  },
  pressablePressed: {
    opacity: 0.9,
  },
  disclosureButton: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    flexDirection: "row",
    alignItems: "center",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  labelRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    overflow: "hidden",
  },
  labelRowStacked: {
    flexDirection: "column",
    alignItems: "flex-start",
  },
  iconBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    marginRight: theme.spacing[1],
    backgroundColor: "transparent",
  },
  label: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.normal,
    flexShrink: 0,
  },
  labelActive: {
    color: theme.colors.foreground,
  },
  labelLoading: {
    color: theme.colors.foreground,
    opacity: 0.72,
  },
  secondaryLabel: {
    flexShrink: 1,
    minWidth: 0,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.normal,
    marginLeft: theme.spacing[2],
  },
  secondaryLabelActive: {
    color: theme.colors.foreground,
  },
  secondaryLabelStacked: {
    marginLeft: 0,
  },
  openFileButton: {
    marginRight: theme.spacing[2],
    marginLeft: theme.spacing[1],
    padding: theme.spacing[1],
    borderRadius: theme.borderRadius.md,
    flexShrink: 0,
  },
  detailWrapper: {
    borderBottomLeftRadius: theme.borderRadius.lg,
    borderBottomRightRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderTopWidth: 0,
    borderColor: theme.colors.border,
    padding: 0,
    gap: 0,
    flexShrink: 1,
    minWidth: 0,
    overflow: "hidden",
    ...(isWeb ? { cursor: "auto" as const, userSelect: "text" as const } : {}),
  },
  pressableExpanded: {
    backgroundColor: theme.colors.surfaceHover,
  },
  pressableExpandedAttached: {
    borderColor: theme.colors.border,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
  // Details that do not sit in a card leave the header as a lone highlighted pill.
  pressableExpandedDetached: {
    borderRadius: theme.borderRadius.full,
  },
  detailWrapperBorderless: {
    borderWidth: 0,
  },
}));

export const AssistantMessage = memo(function AssistantMessage({
  renderFullContent = false,
  occurrenceKey,
  message: written,
  timestamp,
  workspaceRoot,
  serverId,
  client,
  untrusted = false,
  spacing = "default",
  phase,
  sideChatKey,
}: AssistantMessageProps) {
  const { t } = useTranslation();
  // COMPAT(retiredGenerativeUi): a reply cached here or sent by a 0.2.9 computer can hold cards.
  const message = useMemo(() => generativeUiToText(written), [written]);
  const renderedMessage = useMemo(
    () =>
      renderFullContent ? { text: message, capped: false } : capAssistantMessageForRender(message),
    [message, renderFullContent],
  );
  const revealedText = useRevealedText(renderedMessage.text, phase);
  const revealedMessage = renderFullContent ? renderedMessage.text : revealedText;
  const fullMessageByteLength = useMemo(
    () => (renderedMessage.capped && phase === "complete" ? getUtf8ByteLength(message) : null),
    [message, phase, renderedMessage.capped],
  );

  const assistantContainerStyle = useMemo(
    () => [
      assistantMessageStylesheet.container,
      (spacing === "compactTop" || spacing === "compactBoth") &&
        assistantMessageStylesheet.containerCompactTop,
      (spacing === "compactBottom" || spacing === "compactBoth") &&
        assistantMessageStylesheet.containerCompactBottom,
    ],
    [spacing],
  );
  const revealDataSet = useMemo(() => {
    const base = sideChatKey ? { ...MESSAGE_TEXT_DATASET, sideChatKey } : MESSAGE_TEXT_DATASET;
    return isRenderProfileEnabled()
      ? {
          ...base,
          revealKey: occurrenceKey,
          revealLength: String(revealedMessage.length),
        }
      : base;
  }, [occurrenceKey, revealedMessage.length, sideChatKey]);

  const measureMessage = useStableEvent((event: import("react-native").LayoutChangeEvent) => {
    setAssistantMessageHeight({ markdown: revealedMessage, ...event.nativeEvent.layout });
  });
  const replySpeech = useReplySpeechOptional();
  const onReplyLanded = replySpeech?.onReplyLanded;
  // Only a reply that was still arriving while mounted is read as it lands; history never is.
  const sawStreaming = useRef(phase !== "complete");
  useEffect(() => {
    if (phase !== "complete") {
      sawStreaming.current = true;
      return;
    }
    if (!sawStreaming.current) return;
    sawStreaming.current = false;
    onReplyLanded?.(occurrenceKey, message);
  }, [phase, occurrenceKey, message, onReplyLanded]);
  return (
    <View
      testID="assistant-message"
      dataSet={revealDataSet}
      style={assistantContainerStyle}
      onLayout={measureMessage}
    >
      <MarkdownRenderer
        text={revealedMessage}
        agentCommands={!untrusted}
        destinations={untrusted ? "https" : undefined}
        remoteImages={untrusted ? "block" : undefined}
        streaming={phase !== "complete" || revealedMessage.length < renderedMessage.text.length}
        client={client}
        workspaceRoot={workspaceRoot}
        serverId={serverId}
        occurrenceKey={occurrenceKey}
        itemTimestampMs={phase === "complete" ? timestamp : undefined}
      />
      {fullMessageByteLength !== null ? (
        <Text
          testID="assistant-message-capped-notice"
          style={assistantMessageStylesheet.cappedNotice}
        >
          {t("agentStream.messageCapped", { bytes: fullMessageByteLength })}
        </Text>
      ) : null}
    </View>
  );
});

interface SpeakMessageProps {
  message: string;
  timestamp: number;
  disableOuterSpacing?: boolean;
}

const speakMessageStylesheet = StyleSheet.create((theme) => ({
  container: {
    paddingVertical: theme.spacing[3],
  },
  containerSpacing: {
    marginBottom: theme.spacing[4],
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    marginBottom: theme.spacing[2],
  },
  headerLabel: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.normal,
    color: theme.colors.foregroundMuted,
  },
  text: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.content,
    lineHeight: Math.round(theme.fontSize.content * 1.4),
    color: theme.colors.foreground,
  },
}));

export const SpeakMessage = memo(function SpeakMessage({
  message,
  timestamp: _timestamp,
  disableOuterSpacing,
}: SpeakMessageProps) {
  const { t } = useTranslation();
  const resolvedDisableOuterSpacing = useDisableOuterSpacing(disableOuterSpacing);
  const containerStyle = useMemo(
    () => [
      speakMessageStylesheet.container,
      !resolvedDisableOuterSpacing && speakMessageStylesheet.containerSpacing,
    ],
    [resolvedDisableOuterSpacing],
  );

  return (
    <View testID="speak-message" style={containerStyle}>
      <View style={speakMessageStylesheet.header}>
        <ThemedMicVocal size={12} uniProps={foregroundMutedColorMapping} />
        <Text style={speakMessageStylesheet.headerLabel}>{t("message.speak.header")}</Text>
      </View>
      <Text style={speakMessageStylesheet.text}>{message}</Text>
    </View>
  );
});

interface NotificationProps {
  level: "info" | "warning" | "error";
  message: string;
  disableOuterSpacing?: boolean;
}

const notificationStylesheet = StyleSheet.create((theme) => ({
  container: {
    borderRadius: theme.borderRadius.md,
    overflow: "hidden",
  },
  containerSpacing: {
    marginBottom: theme.spacing[1],
  },
  infoBg: {
    backgroundColor: "rgba(147, 197, 253, 0.1)",
  },
  warningBg: {
    backgroundColor: "rgba(245, 158, 11, 0.1)",
  },
  errorBg: {
    backgroundColor: "rgba(239, 68, 68, 0.1)",
  },
  content: {
    paddingHorizontal: theme.spacing[3],
    paddingVertical: 10,
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[2],
  },
  iconContainer: {
    flexShrink: 0,
    height: 20,
    justifyContent: "center",
  },
  textContainer: {
    flex: 1,
  },
  messageText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    lineHeight: 20,
  },
}));

export const Notification = memo(function Notification({
  level,
  message,
  disableOuterSpacing,
}: NotificationProps) {
  const resolvedDisableOuterSpacing = useDisableOuterSpacing(disableOuterSpacing);

  const typeConfig = {
    info: {
      bg: notificationStylesheet.infoBg,
      iconColorMapping: infoColorMapping,
      Icon: ThemedNotificationInfo,
    },
    warning: {
      bg: notificationStylesheet.warningBg,
      iconColorMapping: warningColorMapping,
      Icon: ThemedNotificationWarning,
    },
    error: {
      bg: notificationStylesheet.errorBg,
      iconColorMapping: destructiveColorMapping,
      Icon: ThemedNotificationError,
    },
  };

  const config = typeConfig[level];
  const IconComponent = config.Icon;

  const containerStyle = useMemo(
    () => [
      notificationStylesheet.container,
      !resolvedDisableOuterSpacing && notificationStylesheet.containerSpacing,
      config.bg,
    ],
    [resolvedDisableOuterSpacing, config.bg],
  );
  return (
    <View style={containerStyle}>
      <View style={notificationStylesheet.content}>
        <View style={notificationStylesheet.row}>
          <View style={notificationStylesheet.iconContainer}>
            <IconComponent size={16} uniProps={config.iconColorMapping} />
          </View>
          <View style={notificationStylesheet.textContainer}>
            <Text style={notificationStylesheet.messageText} selectable>
              {presentNotificationMessage(message)}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
});

interface CompactionMarkerProps {
  status: "loading" | "completed";
  trigger?: "auto" | "manual";
  preTokens?: number;
}

const compactionStylesheet = StyleSheet.create((theme) => ({
  container: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    gap: theme.spacing[2],
  },
  line: {
    flex: 1,
    height: 1,
    backgroundColor: theme.colors.border,
  },
  label: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  text: {
    fontFamily: theme.fontFamily.ui,
    fontSize: 13,
    color: theme.colors.foregroundMuted,
  },
}));

export const CompactionMarker = memo(function CompactionMarker({
  status,
  trigger,
  preTokens,
}: CompactionMarkerProps) {
  const label = getCompactionMarkerLabel({ status, trigger, preTokens });

  return (
    <View style={compactionStylesheet.container}>
      <View style={compactionStylesheet.line} />
      <View style={compactionStylesheet.label}>
        {status === "loading" ? (
          <LoadingSpinner size="small" color="#a1a1aa" />
        ) : (
          <Scissors size={12} color="#a1a1aa" />
        )}
        <Text style={compactionStylesheet.text}>{label}</Text>
      </View>
      <View style={compactionStylesheet.line} />
    </View>
  );
});

const StyledSwitchIcon = withUnistyles(ArrowRightLeft, (theme) => ({
  color: theme.colors.foregroundMuted,
}));
const StyledChevronDownIcon = withUnistyles(ChevronDown, (theme) => ({
  color: theme.colors.foregroundMuted,
}));
const StyledChevronRightIcon = withUnistyles(ChevronRight, (theme) => ({
  color: theme.colors.foregroundMuted,
}));

export interface ProviderSwitchMarkerProps {
  serverId?: string | null;
  fromProvider: AgentProvider;
  toProvider: AgentProvider;
  fromModel?: string | null;
  toModel?: string | null;
  context?: ProviderSwitchContextSummary;
}

const providerSwitchStylesheet = StyleSheet.create((theme) => ({
  wrapper: {
    paddingVertical: theme.spacing[2],
    gap: theme.spacing[2],
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    width: "100%",
  },
  line: {
    flex: 1,
    minWidth: 12,
    height: 1,
    backgroundColor: theme.colors.border,
  },
  triggerButton: {
    flexShrink: 1,
    minWidth: 0,
    maxWidth: "85%",
  },
  triggerContent: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 1,
    minWidth: 0,
    maxWidth: "100%",
    gap: theme.spacing[1.5],
  },
  triggerText: {
    flexShrink: 1,
    minWidth: 0,
    fontFamily: theme.fontFamily.ui,
    fontSize: 13,
    color: theme.colors.foregroundMuted,
  },
  chevronSlot: {
    width: 12,
    height: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  detailsCard: {
    alignSelf: "center",
    maxWidth: 480,
    width: "100%",
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
    gap: theme.spacing[1],
  },
  detailRow: {
    fontFamily: theme.fontFamily.ui,
    fontSize: 12,
    color: theme.colors.foregroundMuted,
  },
}));

function resolveProviderSwitchLabel(
  provider: string,
  entries: ReturnType<typeof useProvidersSnapshot>["entries"],
): string {
  return entries?.find((entry) => entry.provider === provider)?.label ?? provider;
}

function resolveProviderSwitchModelLabel(
  provider: string,
  modelId: string | null | undefined,
  entries: ReturnType<typeof useProvidersSnapshot>["entries"],
): string | null {
  if (!modelId) return null;
  const entry = entries?.find((candidate) => candidate.provider === provider);
  return entry?.models?.find((model) => model.id === modelId)?.label ?? modelId;
}

function formatProviderSwitchEndpoint(providerLabel: string, modelLabel: string | null): string {
  return modelLabel ? `${providerLabel} (${modelLabel})` : providerLabel;
}

export const ProviderSwitchMarker = memo(function ProviderSwitchMarker({
  serverId = null,
  fromProvider,
  toProvider,
  fromModel,
  toModel,
  context,
}: ProviderSwitchMarkerProps) {
  const { t } = useTranslation();
  const { entries: providerEntries } = useProvidersSnapshot(serverId);
  const [expanded, setExpanded] = useState(false);
  const handleToggle = useCallback(() => setExpanded((prev) => !prev), []);

  const fromLabel = resolveProviderSwitchLabel(fromProvider, providerEntries);
  const toLabel = resolveProviderSwitchLabel(toProvider, providerEntries);
  const fromModelLabel = resolveProviderSwitchModelLabel(fromProvider, fromModel, providerEntries);
  const toModelLabel = resolveProviderSwitchModelLabel(toProvider, toModel, providerEntries);

  const title = t("message.providerSwitch.switched", {
    from: fromLabel,
    to: toLabel,
  });
  const contextLine = context
    ? t("message.providerSwitch.contextSummary", {
        count: context.includedItems,
        chars: context.charCount.toLocaleString(),
        budget: context.budgetChars.toLocaleString(),
      })
    : null;
  const reasonsLine =
    context?.truncated && context.omittedReasons?.length
      ? t("message.providerSwitch.trimmed", {
          reasons: context.omittedReasons
            .map((reason) => {
              if (reason === "tail_window_limit") {
                return t("message.providerSwitch.reasonTailWindow");
              }
              if (reason === "char_budget") {
                return t("message.providerSwitch.reasonCharBudget");
              }
              return reason;
            })
            .join(", "),
        })
      : null;

  let chevronIcon: React.ReactNode = null;
  if (context) {
    chevronIcon = expanded ? (
      <StyledChevronDownIcon size={12} />
    ) : (
      <StyledChevronRightIcon size={12} />
    );
  }

  return (
    <View style={providerSwitchStylesheet.wrapper} testID="provider-switch-marker">
      <View style={providerSwitchStylesheet.row}>
        <View style={providerSwitchStylesheet.line} />
        <Button
          variant="ghost"
          size="sm"
          style={providerSwitchStylesheet.triggerButton}
          onPress={context ? handleToggle : undefined}
          accessibilityLabel={title}
          testID="provider-switch-marker-toggle"
        >
          <View style={providerSwitchStylesheet.triggerContent}>
            <StyledSwitchIcon size={12} />
            <Text
              style={providerSwitchStylesheet.triggerText}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {title}
            </Text>
            <View style={providerSwitchStylesheet.chevronSlot}>{chevronIcon}</View>
          </View>
        </Button>
        <View style={providerSwitchStylesheet.line} />
      </View>
      {expanded && context ? (
        <View style={providerSwitchStylesheet.detailsCard} testID="provider-switch-marker-details">
          <Text style={providerSwitchStylesheet.detailRow}>
            {`${formatProviderSwitchEndpoint(fromLabel, fromModelLabel)} → ${formatProviderSwitchEndpoint(toLabel, toModelLabel)}`}
          </Text>
          {contextLine ? (
            <Text style={providerSwitchStylesheet.detailRow}>{contextLine}</Text>
          ) : null}
          {reasonsLine ? (
            <Text style={providerSwitchStylesheet.detailRow}>{reasonsLine}</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
});

interface TodoListCardProps {
  items: TodoEntry[];
  activity: TaskActivity;
  disableOuterSpacing?: boolean;
}

function taskActivityIcon(activity: TaskActivity) {
  switch (activity.type) {
    case "added":
      return Plus;
    case "started":
      return CircleDot;
    case "completed":
      return Check;
    default:
      return CheckSquare;
  }
}

const todoListCardStylesheet = StyleSheet.create((theme) => ({
  detailsWrapper: {
    padding: theme.spacing[2],
  },
  list: {
    gap: theme.spacing[1],
  },
  emptyText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
}));

export const TodoListCard = memo(function TodoListCard({
  items,
  activity,
  disableOuterSpacing,
}: TodoListCardProps) {
  const { t } = useTranslation();
  const [isExpanded, setIsExpanded] = useState(false);
  const activityDisplay = useMemo(() => {
    if (activity.type === "created") {
      return {
        label: t("message.todo.activity.created", { count: activity.count }),
        secondaryLabel: undefined,
      };
    }
    return {
      label: t(`message.todo.activity.${activity.type}`),
      secondaryLabel: activity.task,
    };
  }, [activity, t]);

  const hold = useDisclosureHold();
  const toggleExpanded = useCallback(() => setIsExpanded((prev) => !prev), []);
  const handleToggle = useCallback(() => hold(toggleExpanded), [hold, toggleExpanded]);

  const renderDetails = useCallback(() => {
    return (
      <View style={todoListCardStylesheet.detailsWrapper}>
        <View style={todoListCardStylesheet.list}>
          {items.length === 0 ? (
            <Text style={todoListCardStylesheet.emptyText}>{t("message.todo.empty")}</Text>
          ) : (
            items.map((item) => <TaskListRow key={item.id ?? item.text} task={item} />)
          )}
        </View>
      </View>
    );
  }, [items, t]);

  return (
    <ExpandableBadge
      label={activityDisplay.label}
      secondaryLabel={activityDisplay.secondaryLabel}
      icon={taskActivityIcon(activity)}
      isExpanded={isExpanded}
      onToggle={handleToggle}
      renderDetails={renderDetails}
      disableOuterSpacing={disableOuterSpacing}
    />
  );
});

interface ExpandableBadgeProps {
  label: string;
  secondaryLabel?: string;
  icon?: ComponentType<{ size?: number; color?: string }>;
  isExpanded: boolean;
  style?: StyleProp<ViewStyle>;
  onToggle?: () => void;
  onOpenFile?: () => void;
  renderDetails?: () => ReactNode;
  isLoading?: boolean;
  isError?: boolean;
  /** Amber, not red: the call failed but may already have happened. */
  isWarning?: boolean;
  isLastInSequence?: boolean;
  disableOuterSpacing?: boolean;
  borderlessWhenExpanded?: boolean;
  testID?: string;
}

interface ExpandableBadgeSecondaryLabelProps {
  secondaryLabel?: string;
  secondaryLabelStyle: StyleProp<TextStyle>;
  onLayout: ((event: LayoutChangeEvent) => void) | undefined;
}

function ExpandableBadgeSecondaryLabel({
  secondaryLabel,
  secondaryLabelStyle,
  onLayout,
}: ExpandableBadgeSecondaryLabelProps) {
  if (!secondaryLabel) {
    return null;
  }
  return (
    <Text style={secondaryLabelStyle} numberOfLines={1} onLayout={onLayout}>
      {secondaryLabel}
    </Text>
  );
}

interface ExpandableBadgeLabelRowProps {
  label: string;
  labelStyle: StyleProp<TextStyle>;
  secondaryLabel?: string;
  secondaryLabelStyle: StyleProp<TextStyle>;
  isLoading: boolean;
}

function ExpandableBadgeLabelRow({
  label,
  labelStyle,
  secondaryLabel,
  secondaryLabelStyle,
  isLoading,
}: ExpandableBadgeLabelRowProps) {
  const measuring = useLabelMeasurements(isLoading);
  const isCompact = useIsCompactFormFactor();
  return (
    <View
      style={[
        expandableBadgeStylesheet.labelRow,
        isCompact && expandableBadgeStylesheet.labelRowStacked,
      ]}
      onLayout={measuring.onRowLayout}
    >
      <Text style={labelStyle} numberOfLines={1} onLayout={measuring.onLabelLayout}>
        {label}
      </Text>
      <ExpandableBadgeSecondaryLabel
        secondaryLabel={secondaryLabel}
        secondaryLabelStyle={secondaryLabelStyle}
        onLayout={measuring.onSecondaryLayout}
      />
      {isLoading ? (
        <LabelShimmer
          label={label}
          secondaryLabel={secondaryLabel}
          labelStyle={expandableBadgeStylesheet.label}
          secondaryLabelStyle={expandableBadgeStylesheet.secondaryLabel}
          measurements={measuring.measurements}
        />
      ) : null}
    </View>
  );
}

// HACK: lucide ships every icon inside a 24×24 viewBox where the path
// doesn't touch the edges — there's per-icon internal padding. The layout
// already places the SVG element's box on the rail, but the visible glyph
// inside the SVG sits inset by a few pixels (and the inset amount differs
// per icon — chevron-right paints only in the right half of its viewBox,
// regular tool icons paint roughly the full viewBox minus ~1 unit margin).
//
// Lucide has no viewBox knob, so the only way to nudge the visible glyph
// flush with the rail is a per-icon negative margin. Cosmetic; not exact —
// every lucide icon has slightly different padding and we're not measuring
// each one. Two buckets is the compromise:
//   - LUCIDE_TOOL_ICON_NUDGE_LEFT: regular tool icons (path mostly fills
//     the viewBox); needs ~1px left shift.
//   - LUCIDE_CHEVRON_NUDGE_LEFT: chevron-right (path in right half of
//     viewBox, and drawn larger than the tool icons); needs ~4px left shift.
// If we ever want this exact, the principled fix is a custom <Svg> wrapper
// with a tight viewBox per icon — see option (2) in the design discussion.
const LUCIDE_TOOL_ICON_NUDGE_LEFT: ViewStyle = { marginLeft: -1 };
const LUCIDE_CHEVRON_NUDGE_LEFT: ViewStyle = { marginLeft: -4 };
// 1.3× the 12px tool icons. The chevron takes its size and direction from the icon itself because a
// scale or rotate transform inside a scroll view stops GPUI from compositing its scroll layer.
const DISCLOSURE_CHEVRON_SIZE = 15.6;

function renderExpandableBadgeIcon({
  isError,
  isWarning,
  isActive,
  ThemedIcon,
}: {
  isError: boolean;
  isWarning: boolean | undefined;
  isActive: boolean;
  ThemedIcon: ComponentType<{ size?: number; uniProps?: typeof foregroundColorMapping }> | null;
}): ReactNode {
  if (isError) {
    return (
      <View style={LUCIDE_TOOL_ICON_NUDGE_LEFT}>
        <ThemedTriangleAlertIcon
          size={12}
          opacity={0.8}
          uniProps={isWarning ? warningColorMapping : destructiveColorMapping}
        />
      </View>
    );
  }
  if (ThemedIcon) {
    return (
      <View style={LUCIDE_TOOL_ICON_NUDGE_LEFT}>
        <ThemedIcon
          size={12}
          uniProps={isActive ? foregroundColorMapping : mutedForegroundColorMapping}
        />
      </View>
    );
  }
  return null;
}

function renderExpandableBadgeIconSlot({
  showChevron,
  isExpanded,
  iconNode,
}: {
  showChevron: boolean;
  isExpanded: boolean;
  iconNode: ReactNode;
}): ReactNode {
  if (showChevron) {
    const Chevron = isExpanded ? ThemedChevronDownIcon : ThemedChevronRightIcon;
    return (
      <View style={LUCIDE_CHEVRON_NUDGE_LEFT}>
        <Chevron size={DISCLOSURE_CHEVRON_SIZE} uniProps={foregroundColorMapping} />
      </View>
    );
  }
  return iconNode;
}

function useDetailWheelPropagationBlocker(input: {
  detailWrapperRef: React.RefObject<View | null>;
  enabled: boolean;
}): void {
  const { detailWrapperRef, enabled } = input;
  useEffect(() => {
    if (!enabled) {
      return () => {};
    }
    const rawRef: unknown = detailWrapperRef.current;
    if (!(rawRef instanceof HTMLElement)) {
      return () => {};
    }
    const node = rawRef;
    const stopWheelPropagation = (event: WheelEvent) => {
      if (shouldStopDetailWheelPropagation(node, event)) {
        event.stopPropagation();
      }
    };
    node.addEventListener("wheel", stopWheelPropagation, { passive: true });
    return () => {
      node.removeEventListener("wheel", stopWheelPropagation);
    };
  }, [detailWrapperRef, enabled]);
}

export const ExpandableBadge = memo(function ExpandableBadge({
  label,
  style,
  secondaryLabel,
  icon,
  isExpanded,
  onToggle,
  onOpenFile,
  renderDetails,
  isLoading = false,
  isError = false,
  isWarning,
  isLastInSequence = false,
  disableOuterSpacing,
  borderlessWhenExpanded = false,
  testID,
}: ExpandableBadgeProps) {
  const { t } = useTranslation();
  const resolvedDisableOuterSpacing = useDisableOuterSpacing(disableOuterSpacing);
  const { finePointer } = usePointerCapabilities();
  const [isHovered, setIsHovered] = useState(false);
  const [isOpenFileHovered, setIsOpenFileHovered] = useState(false);
  const [isPressed, setIsPressed] = useState(false);
  const isInteractive = Boolean(onToggle);
  const hasDetailContent = Boolean(renderDetails);
  const detailContent = hasDetailContent && isExpanded ? renderDetails?.() : null;
  const detailWrapperRef = useRef<View | null>(null);

  const handleHoverIn = useCallback(() => setIsHovered(true), []);
  const handleHoverOut = useCallback(() => {
    setIsHovered(false);
    setIsPressed(false);
  }, []);
  const handlePressIn = useCallback(() => setIsPressed(true), []);
  const handlePressOut = useCallback(() => setIsPressed(false), []);
  const handleOpenFilePress = useCallback(
    (event: GestureResponderEvent) => {
      event.stopPropagation?.();
      onOpenFile?.();
    },
    [onOpenFile],
  );
  const handleOpenFileHoverIn = useCallback(() => setIsOpenFileHovered(true), []);
  const handleOpenFileHoverOut = useCallback(() => setIsOpenFileHovered(false), []);

  useDetailWheelPropagationBlocker({
    detailWrapperRef,
    enabled: !isNative && isExpanded && hasDetailContent,
  });

  const containerStyle = useMemo(
    () => [
      expandableBadgeStylesheet.container,
      !resolvedDisableOuterSpacing &&
        (isLastInSequence
          ? expandableBadgeStylesheet.containerLastInSequence
          : expandableBadgeStylesheet.containerSpacing),
      style,
    ],
    [isLastInSequence, resolvedDisableOuterSpacing, style],
  );

  const pressableStyle = useMemo(
    () => [
      expandableBadgeStylesheet.pressable,
      isPressed && isInteractive ? expandableBadgeStylesheet.pressablePressed : null,
      isExpanded && expandableBadgeStylesheet.pressableExpanded,
      isExpanded &&
        (borderlessWhenExpanded
          ? expandableBadgeStylesheet.pressableExpandedDetached
          : expandableBadgeStylesheet.pressableExpandedAttached),
    ],
    [borderlessWhenExpanded, isExpanded, isInteractive, isPressed],
  );

  const detailWrapperStyle = useMemo(
    () => [
      expandableBadgeStylesheet.detailWrapper,
      borderlessWhenExpanded && expandableBadgeStylesheet.detailWrapperBorderless,
    ],
    [borderlessWhenExpanded],
  );

  const accessibilityState = useMemo(
    () => (isInteractive ? { expanded: isExpanded } : undefined),
    [isExpanded, isInteractive],
  );

  const isActive = isHovered || isExpanded;

  const labelStyle = useMemo(
    () => [
      expandableBadgeStylesheet.label,
      isActive && expandableBadgeStylesheet.labelActive,
      isLoading && expandableBadgeStylesheet.labelLoading,
    ],
    [isActive, isLoading],
  );

  // A phone stacks the label above the summary; the shimmer mask must stack the same way.
  const isCompactLayout = useIsCompactFormFactor();
  const secondaryLabelStyle = useMemo(
    () => [
      expandableBadgeStylesheet.secondaryLabel,
      isActive && expandableBadgeStylesheet.secondaryLabelActive,
      isCompactLayout && expandableBadgeStylesheet.secondaryLabelStacked,
    ],
    [isActive, isCompactLayout],
  );

  const ThemedIcon = useMemo(() => (icon ? withUnistyles(icon) : null), [icon]);
  const iconNode = renderExpandableBadgeIcon({ isError, isWarning, isActive, ThemedIcon });
  const iconSlotNode = renderExpandableBadgeIconSlot({
    showChevron: isInteractive && isActive,
    isExpanded,
    iconNode,
  });

  const pressHandlers = isInteractive
    ? {
        onPress: onToggle,
        onPressIn: handlePressIn,
        onPressOut: handlePressOut,
        accessibilityRole: "button" as const,
      }
    : {};

  const allowsBadgePointerHover = finePointer || isWeb;

  return (
    <View
      style={containerStyle}
      testID={testID}
      onPointerEnter={allowsBadgePointerHover ? handleHoverIn : undefined}
      onPointerLeave={allowsBadgePointerHover ? handleHoverOut : undefined}
    >
      <View style={[pressableStyle, expandableBadgeStylesheet.headerRow]}>
        <Pressable
          {...pressHandlers}
          disabled={!isInteractive}
          accessibilityState={accessibilityState}
          style={expandableBadgeStylesheet.disclosureButton}
        >
          <View style={expandableBadgeStylesheet.iconBadge}>{iconSlotNode}</View>
          <ExpandableBadgeLabelRow
            label={label}
            labelStyle={labelStyle}
            secondaryLabel={secondaryLabel}
            secondaryLabelStyle={secondaryLabelStyle}
            isLoading={isLoading}
          />
        </Pressable>
        {onOpenFile && isHovered ? (
          <Pressable
            onPress={handleOpenFilePress}
            onHoverIn={handleOpenFileHoverIn}
            onHoverOut={handleOpenFileHoverOut}
            accessibilityRole="button"
            accessibilityLabel={t("message.actions.openFile")}
            testID="tool-call-open-file"
            style={expandableBadgeStylesheet.openFileButton}
            hitSlop={6}
          >
            <ThemedFileSymlinkIcon
              size={14}
              uniProps={isOpenFileHovered ? foregroundColorMapping : foregroundMutedColorMapping}
            />
          </Pressable>
        ) : null}
      </View>
      {detailContent ? (
        <View ref={detailWrapperRef} style={detailWrapperStyle}>
          {detailContent}
        </View>
      ) : null}
    </View>
  );
}, areExpandableBadgePropsEqual);

function areExpandableBadgePropsEqual(previous: ExpandableBadgeProps, next: ExpandableBadgeProps) {
  if (previous.label !== next.label) return false;
  if (previous.secondaryLabel !== next.secondaryLabel) return false;
  if (previous.icon !== next.icon) return false;
  if (previous.isExpanded !== next.isExpanded) return false;
  if (previous.style !== next.style) return false;
  if (previous.isLoading !== next.isLoading) return false;
  if (previous.isError !== next.isError) return false;
  if (previous.isWarning !== next.isWarning) return false;
  if (previous.isLastInSequence !== next.isLastInSequence) return false;
  if (previous.disableOuterSpacing !== next.disableOuterSpacing) return false;
  if (previous.borderlessWhenExpanded !== next.borderlessWhenExpanded) return false;
  if (previous.testID !== next.testID) return false;
  if (previous.onToggle !== next.onToggle) return false;
  if (previous.onOpenFile !== next.onOpenFile) return false;
  if (previous.renderDetails !== next.renderDetails) return false;
  return true;
}

interface ToolCallProps {
  serverId?: string;
  toolName: string;
  mcp?: McpToolIdentity;
  args?: unknown;
  result?: unknown;
  error?: unknown;
  status: "executing" | "running" | "completed" | "failed" | "canceled";
  detail?: ToolCallDetail;
  cwd?: string;
  metadata?: Record<string, unknown>;
  isLastInSequence?: boolean;
  disableOuterSpacing?: boolean;
  onInlineDetailsExpandedChange?: (expanded: boolean) => void;
  onOpenFilePath?: (filePath: string) => void;
  defaultExpanded?: boolean;
  forceInline?: boolean;
  maxDetailHeight?: number;
  itemId: string;
  /** Shown as its own row rather than inside a tool call group. */
  standalone?: boolean;
}

export const ToolCall = memo(function ToolCall({
  serverId,
  toolName,
  mcp,
  args,
  result,
  error,
  status,
  detail,
  cwd,
  metadata,
  isLastInSequence = false,
  disableOuterSpacing,
  onInlineDetailsExpandedChange,
  onOpenFilePath,
  defaultExpanded,
  forceInline = false,
  maxDetailHeight = 400,
  itemId,
  standalone = true,
}: ToolCallProps) {
  const { openToolCall } = useToolCallSheet();
  const { expanded: isExpanded, toggle: toggleExpanded } = useToolCallExpanded({
    callId: itemId,
    defaultExpanded: defaultExpanded ?? false,
    standalone,
  });

  const isMobile = useIsCompactFormFactor();
  const shouldRenderInline = !isMobile || forceInline;
  const hold = useDisclosureHold();

  const effectiveDetail = useMemo<ToolCallDetail | undefined>(() => {
    if (detail) {
      return detail;
    }
    if (args !== undefined || result !== undefined) {
      return {
        type: "unknown",
        input: args ?? null,
        output: result ?? null,
      };
    }
    return undefined;
  }, [detail, args, result]);

  const targetAgentTitle = useTargetAgentTitle({
    serverId,
    toolName,
    mcp,
    detail: effectiveDetail,
  });
  const presentation = useMemo(
    () =>
      buildToolCallPresentation({
        toolName,
        mcp,
        status,
        error: error ?? null,
        detail: effectiveDetail,
        metadata,
        cwd,
        targetAgentTitle,
        resolveIcon: resolveToolCallIcon,
      }),
    [toolName, mcp, status, error, effectiveDetail, metadata, cwd, targetAgentTitle],
  );
  const handleOpenFile = useMemo(() => {
    const openFilePath = presentation.openFilePath;
    if (!openFilePath || !onOpenFilePath) {
      return undefined;
    }
    return () => onOpenFilePath(openFilePath);
  }, [presentation.openFilePath, onOpenFilePath]);

  const handleToggle = useCallback(() => {
    if (!shouldRenderInline) {
      openToolCall({
        toolName,
        mcp,
        displayName: presentation.displayName,
        summary: presentation.summary,
        detail: presentation.detail,
        errorText: presentation.errorText,
        icon: presentation.icon,
        showLoadingSkeleton: presentation.isLoadingDetails,
      });
    } else {
      hold(toggleExpanded);
    }
  }, [
    hold,
    shouldRenderInline,
    toggleExpanded,
    openToolCall,
    toolName,
    mcp,
    presentation.detail,
    presentation.displayName,
    presentation.summary,
    presentation.errorText,
    presentation.icon,
    presentation.isLoadingDetails,
  ]);

  useEffect(() => {
    if (!onInlineDetailsExpandedChange) {
      return;
    }
    if (!shouldRenderInline) {
      onInlineDetailsExpandedChange(false);
      return;
    }
    onInlineDetailsExpandedChange(isExpanded);
  }, [isExpanded, shouldRenderInline, onInlineDetailsExpandedChange]);

  useEffect(() => {
    if (!onInlineDetailsExpandedChange) {
      return () => {};
    }
    return () => {
      onInlineDetailsExpandedChange(false);
    };
  }, [onInlineDetailsExpandedChange]);

  // Render inline details for desktop
  const renderDetails = useCallback(() => {
    if (!shouldRenderInline) return null;
    return (
      <ToolCallDetailsContent
        borderless
        toolName={toolName}
        mcp={mcp}
        detail={presentation.detail}
        errorText={presentation.errorText}
        maxHeight={maxDetailHeight}
        showLoadingSkeleton={presentation.isLoadingDetails}
      />
    );
  }, [
    shouldRenderInline,
    toolName,
    mcp,
    presentation.detail,
    presentation.errorText,
    presentation.isLoadingDetails,
    maxDetailHeight,
  ]);

  if (presentation.isPlan && effectiveDetail?.type === "plan") {
    return (
      <PlanCard
        text={effectiveDetail.text}
        outcome={presentation.planOutcome}
        testID="timeline-plan-card"
        disableOuterSpacing={disableOuterSpacing}
      />
    );
  }

  return (
    <ExpandableBadge
      testID="tool-call-badge"
      label={presentation.displayName}
      secondaryLabel={
        [presentation.outcomeLabel, presentation.summary].filter(Boolean).join(" · ") || undefined
      }
      icon={presentation.icon}
      isExpanded={shouldRenderInline && isExpanded}
      onToggle={presentation.canOpenDetails ? handleToggle : undefined}
      onOpenFile={handleOpenFile}
      renderDetails={presentation.canOpenDetails && shouldRenderInline ? renderDetails : undefined}
      isLoading={status === "running" || status === "executing"}
      isError={status === "failed"}
      isWarning={presentation.outcomeLabel !== undefined}
      isLastInSequence={isLastInSequence}
      disableOuterSpacing={disableOuterSpacing}
    />
  );
}, areToolCallPropsEqual);

function areToolCallPropsEqual(previous: ToolCallProps, next: ToolCallProps) {
  if (previous.toolName !== next.toolName) return false;
  if (previous.mcp !== next.mcp) return false;
  if (previous.serverId !== next.serverId) return false;
  if (previous.args !== next.args) return false;
  if (previous.result !== next.result) return false;
  if (previous.error !== next.error) return false;
  if (previous.status !== next.status) return false;
  if (previous.detail !== next.detail) return false;
  if (previous.cwd !== next.cwd) return false;
  if (previous.metadata !== next.metadata) return false;
  if (previous.isLastInSequence !== next.isLastInSequence) return false;
  if (previous.disableOuterSpacing !== next.disableOuterSpacing) return false;
  if (previous.onOpenFilePath !== next.onOpenFilePath) return false;
  if (previous.defaultExpanded !== next.defaultExpanded) return false;
  if (previous.forceInline !== next.forceInline) return false;
  if (previous.maxDetailHeight !== next.maxDetailHeight) return false;
  if (previous.itemId !== next.itemId) return false;
  if (previous.standalone !== next.standalone) return false;
  return true;
}
