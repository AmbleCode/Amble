// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { AgentMetric } from "@getpaseo/protocol/agent-types";
import React, { memo, useCallback, useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { SPACING, type Theme } from "@/styles/theme";
import type { TurnTiming } from "@/timeline/turn-time";
import { getAssistantReply, type StreamItem, type TimelinePosition } from "@/types/stream";
import {
  collectAssistantResponseContentForStreamRenderStrategy,
  type StreamStrategy,
} from "./strategy";
import { resolveAssistantTurnForkBoundary, type AssistantTurnForkBoundary } from "./turn-boundary";
import {
  AssistantTurnFooter,
  LiveElapsed,
  SideChatButton,
  STREAM_METADATA_FONT_SIZE,
  type AssistantForkTarget,
} from "@/components/message";
import type { TurnFooterHost } from "./layout";
import { AssistantForkMenu } from "@/components/assistant-fork-menu";
import { SyncedLoader } from "@/components/synced-loader";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { isNative } from "@/constants/platform";
import { ResponseReportButton } from "@/features/safety/safety-reporting";
import { ReplySpeedLabel } from "@/features/agent-session/reply-speed";
import { ReplyReactions } from "@/features/agent-session/message-reactions";
import { SaveMessageButton } from "@/features/agent-session/bots/bot-extras/save-message";
import type { TurnActivity } from "./turn-activity";

const ThemedSyncedLoader = withUnistyles(SyncedLoader);
const workingIndicatorColorMapping = (theme: Theme) => ({ color: theme.colors.foreground });
export const TURN_FOOTER_BOTTOM_SPACING = SPACING[8];
// Every footer variant (running, completed with Copy, completed with only its duration) gets
// this content height, so a turn ending swaps the footer's controls without moving the rows
// above it.
const TURN_FOOTER_CONTENT_HEIGHT = 24;

export type TurnContentStrategy = StreamStrategy;
export type AssistantTurnForkHandler = (input: {
  target: AssistantForkTarget;
  boundary: AssistantTurnForkBoundary;
}) => Promise<void> | void;
export type AssistantTurnSideChatHandler = (input: {
  boundary?: AssistantTurnForkBoundary;
  anchorText: string;
}) => Promise<void> | void;
export type InFlightTurnSideChatHandler = () => Promise<void> | void;
export type SendToMainChatHandler = (text: string) => Promise<void> | void;
/**
 * Fork handler for the turn that is still streaming. It deliberately takes no
 * boundary: `selectForkContextRows` projects the entire timeline when neither
 * boundary field is given, which is what captures the partially streamed text
 * the user is watching. Pinning a boundary here would silently drop the live
 * response — the opposite of what a fork button next to the loader promises.
 *
 * Kept separate from `AssistantTurnForkHandler` (whose `boundary` stays
 * required) so the compiler keeps enforcing that completed turns always pin one.
 */
export type InFlightTurnForkHandler = (target: AssistantForkTarget) => Promise<void> | void;

export const TurnFooter = memo(function TurnFooter({
  isRunning,
  inFlightTurnStartedAt,
  activity,
  host,
  strategy,
  supportsTimelineCursor,
  onForkAssistantTurn,
  onForkInFlightTurn,
  onSideChatAssistantTurn,
  onSideChatInFlightTurn,
  onSendToMainChat,
}: {
  isRunning: boolean;
  inFlightTurnStartedAt: Date | null;
  activity?: TurnActivity | null;
  host: TurnFooterHost | null;
  strategy: TurnContentStrategy;
  supportsTimelineCursor: boolean;
  onForkAssistantTurn?: AssistantTurnForkHandler;
  onForkInFlightTurn?: InFlightTurnForkHandler;
  onSideChatAssistantTurn?: AssistantTurnSideChatHandler;
  onSideChatInFlightTurn?: InFlightTurnSideChatHandler;
  onSendToMainChat?: SendToMainChatHandler;
}) {
  if (isRunning) {
    return (
      <TurnFooterRow>
        <RunningTurnFooter
          inFlightTurnStartedAt={inFlightTurnStartedAt}
          activity={activity}
          onForkInFlightTurn={onForkInFlightTurn}
          onSideChatInFlightTurn={onSideChatInFlightTurn}
        />
      </TurnFooterRow>
    );
  }
  if (!host) {
    return null;
  }
  return (
    <CompletedTurnFooterRow
      strategy={strategy}
      items={host.items}
      timing={host.timing}
      startIndex={host.startIndex}
      turnMetrics={host.turnMetrics}
      supportsTimelineCursor={supportsTimelineCursor}
      onForkAssistantTurn={onForkAssistantTurn}
      onSideChatAssistantTurn={onSideChatAssistantTurn}
      onSendToMainChat={onSendToMainChat}
    />
  );
});

export const CompletedTurnFooterRow = memo(function CompletedTurnFooterRow({
  strategy,
  items,
  timing,
  startIndex,
  turnMetrics,
  nextTurnCursor,
  supportsTimelineCursor,
  onForkAssistantTurn,
  onSideChatAssistantTurn,
  onSendToMainChat,
}: {
  strategy: TurnContentStrategy;
  items: StreamItem[];
  timing?: TurnTiming;
  startIndex: number;
  turnMetrics?: AgentMetric[];
  nextTurnCursor?: TimelinePosition;
  supportsTimelineCursor: boolean;
  onForkAssistantTurn?: AssistantTurnForkHandler;
  onSideChatAssistantTurn?: AssistantTurnSideChatHandler;
  onSendToMainChat?: SendToMainChatHandler;
}) {
  return (
    <TurnFooterRow>
      <CompletedTurnFooter
        strategy={strategy}
        items={items}
        timing={timing}
        startIndex={startIndex}
        turnMetrics={turnMetrics}
        nextTurnCursor={nextTurnCursor}
        supportsTimelineCursor={supportsTimelineCursor}
        onForkAssistantTurn={onForkAssistantTurn}
        onSideChatAssistantTurn={onSideChatAssistantTurn}
        onSendToMainChat={onSendToMainChat}
      />
    </TurnFooterRow>
  );
});

const WorkingIndicator = memo(function WorkingIndicator({
  inFlightTurnStartedAt = null,
  activity = null,
  onForkInFlightTurn,
  onSideChatInFlightTurn,
}: {
  inFlightTurnStartedAt?: Date | null;
  activity?: TurnActivity | null;
  onForkInFlightTurn?: InFlightTurnForkHandler;
  onSideChatInFlightTurn?: InFlightTurnSideChatHandler;
}) {
  const { t } = useTranslation();
  const active = useRetainedPanelActive();
  const activityLabel = activity
    ? activity.kind === "tool"
      ? t("turnWorkLog.tool", { name: activity.name })
      : t(`turnWorkLog.${activity.kind}`)
    : null;
  return (
    <View style={stylesheet.turnFooterContent}>
      <View style={stylesheet.workingLoader}>
        <ThemedSyncedLoader size={14} uniProps={workingIndicatorColorMapping} />
      </View>
      {activityLabel ? (
        <Text style={stylesheet.workLog} numberOfLines={1} testID="turn-working-activity">
          {activityLabel}
        </Text>
      ) : null}
      {/* Match the completed-turn footer: actions precede timing metadata. */}
      {onForkInFlightTurn ? <AssistantForkMenu onFork={onForkInFlightTurn} /> : null}
      {onSideChatInFlightTurn ? (
        <SideChatButton
          onPress={onSideChatInFlightTurn}
          containerStyle={stylesheet.inFlightSideChatButton}
          testID="in-flight-turn-side-chat"
        />
      ) : null}
      {inFlightTurnStartedAt ? (
        <LiveElapsed
          startedAt={inFlightTurnStartedAt}
          active={active}
          style={stylesheet.workingElapsed}
          testID="turn-working-elapsed"
        />
      ) : null}
    </View>
  );
});

function RunningTurnFooter({
  inFlightTurnStartedAt,
  activity,
  onForkInFlightTurn,
  onSideChatInFlightTurn,
}: {
  inFlightTurnStartedAt: Date | null;
  activity?: TurnActivity | null;
  onForkInFlightTurn?: InFlightTurnForkHandler;
  onSideChatInFlightTurn?: InFlightTurnSideChatHandler;
}) {
  return (
    <View style={stylesheet.turnFooterSlot} testID="turn-working-indicator">
      <WorkingIndicator
        inFlightTurnStartedAt={inFlightTurnStartedAt}
        activity={activity}
        onForkInFlightTurn={onForkInFlightTurn}
        onSideChatInFlightTurn={onSideChatInFlightTurn}
      />
    </View>
  );
}

function CompletedTurnFooter({
  strategy,
  items,
  timing,
  startIndex,
  turnMetrics,
  nextTurnCursor,
  supportsTimelineCursor,
  onForkAssistantTurn,
  onSideChatAssistantTurn,
  onSendToMainChat,
}: {
  strategy: TurnContentStrategy;
  items: StreamItem[];
  timing?: TurnTiming;
  startIndex: number;
  turnMetrics?: AgentMetric[];
  nextTurnCursor?: TimelinePosition;
  supportsTimelineCursor: boolean;
  onForkAssistantTurn?: AssistantTurnForkHandler;
  onSideChatAssistantTurn?: AssistantTurnSideChatHandler;
  onSendToMainChat?: SendToMainChatHandler;
}) {
  const getContent = useCallback(
    () =>
      collectAssistantResponseContentForStreamRenderStrategy({
        strategy,
        items,
        startIndex,
      }),
    [strategy, items, startIndex],
  );
  const firstItem = items[startIndex];
  const speechId = firstItem?.kind === "assistant_message" ? `turn:${firstItem.id}` : undefined;
  const boundary = resolveAssistantTurnForkBoundary({
    items,
    startIndex,
    nextTurnCursor,
    supportsTimelineCursor,
  });
  const handleFork = useCallback(
    (target: AssistantForkTarget) => {
      if (!boundary) {
        return;
      }
      return onForkAssistantTurn?.({ target, boundary });
    },
    [boundary, onForkAssistantTurn],
  );
  const handleSideChat = useCallback(() => {
    if (!onSideChatAssistantTurn) return;
    return onSideChatAssistantTurn({
      boundary,
      anchorText: getContent(),
    });
  }, [boundary, getContent, onSideChatAssistantTurn]);
  return (
    <View style={stylesheet.turnFooterSlot}>
      <AssistantTurnFooter
        getContent={getAssistantReply(items[startIndex]) ? getContent : undefined}
        speechId={speechId}
        completedAt={timing?.completedAt}
        durationMs={timing?.durationMs}
        onFork={boundary && onForkAssistantTurn ? handleFork : undefined}
        onSideChat={onSideChatAssistantTurn ? handleSideChat : undefined}
        onSendToMainChat={onSendToMainChat}
        metrics={turnMetrics}
      />
      <ReplyReactions messageId={getAssistantReply(items[startIndex])?.messageId} />
      <SaveMessageButton
        messageId={getAssistantReply(items[startIndex])?.messageId}
        role="bot"
        getContent={getContent}
      />
      <ReplySpeedLabel metrics={turnMetrics} />
      {/* Phones only. Its touch target is taller than the row, so it overflows instead of growing it. */}
      {isNative ? (
        <View style={stylesheet.turnFooterAction}>
          <ResponseReportButton getContent={getContent} />
        </View>
      ) : null}
    </View>
  );
}

function TurnFooterRow({ children }: { children: ReactNode }) {
  const rowStyle = useMemo(() => [stylesheet.streamItemWrapper, stylesheet.turnFooterRow], []);
  return (
    <View style={rowStyle} testID="turn-footer">
      {children}
    </View>
  );
}

const stylesheet = StyleSheet.create((theme) => ({
  streamItemWrapper: {
    width: "100%",
    maxWidth: theme.contentMaxWidth,
    alignSelf: "center",
    paddingHorizontal: theme.spacing[2],
  },
  // The message above drops its bottom padding for the footer (compactBottom), so this margin
  // alone sets the gap. 20 puts the footer as far below the text as the text sits below a
  // tool row: 12 message padding + 4 stream gap + 5 badge padding/border, less the footer's
  // 1px taller row.
  turnFooterRow: {
    marginTop: theme.spacing[4] + theme.spacing[1],
  },
  turnFooterSlot: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    alignSelf: "stretch",
    minHeight: TURN_FOOTER_CONTENT_HEIGHT + TURN_FOOTER_BOTTOM_SPACING,
    paddingBottom: TURN_FOOTER_BOTTOM_SPACING,
  },
  turnFooterAction: {
    height: TURN_FOOTER_CONTENT_HEIGHT,
    justifyContent: "center",
  },
  turnFooterContent: {
    height: TURN_FOOTER_CONTENT_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-start",
    gap: theme.spacing[3],
  },
  workingElapsed: {
    color: theme.colors.foregroundMuted,
    fontSize: STREAM_METADATA_FONT_SIZE,
    fontVariant: ["tabular-nums"],
  },
  workLog: {
    flexShrink: 1,
    color: theme.colors.foregroundMuted,
    fontSize: STREAM_METADATA_FONT_SIZE,
  },
  workingLoader: {
    marginLeft: -2,
  },
  inFlightSideChatButton: {
    alignSelf: "center",
    padding: theme.spacing[1],
    paddingTop: theme.spacing[1],
    marginTop: 0,
    marginLeft: -theme.spacing[1],
  },
}));
