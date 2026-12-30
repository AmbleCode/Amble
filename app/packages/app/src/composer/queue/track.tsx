// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useMemo, type ReactElement, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useShallow } from "zustand/shallow";
import ArrowRightLeft from "lucide-react-native/icons/arrow-right-left";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import Bot from "lucide-react-native/icons/bot";
import Clock from "lucide-react-native/icons/clock";
import GitPullRequest from "lucide-react-native/icons/git-pull-request";
import Monitor from "lucide-react-native/icons/monitor";
import Paperclip from "lucide-react-native/icons/paperclip";
import Pause from "lucide-react-native/icons/pause";
import Pencil from "lucide-react-native/icons/pencil";
import X from "lucide-react-native/icons/x";
import type { PaseoAgentQueueItem } from "@getpaseo/client";
import { useAgentQueue } from "@/agent-queue";
import { Button } from "@/components/ui/button";
import { mutedIconColorMapping } from "@/components/ui/icon-button-chrome";
import { paneContentToolbarIconSize, ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { SendBehavior } from "@/composer/input/state";
import { COMPOSER_PADDING_HORIZONTAL } from "@/composer/input/toolbar-rails";
import { placeOfRow, rememberEditPlace } from "@/features/queueing/host-queue/edit-place";
import { QueuedImages } from "@/features/queueing/host-queue/images";
import { QueueMessageText } from "@/features/queueing/host-queue/message";
import { useQueuedImages } from "@/features/queueing/host-queue/previews";
import { QueueReorderList, type QueuePlace } from "@/features/queueing/reorder";
import { QueueScroll } from "@/features/queueing/reorder/queue-scroll";
import { QueueCard } from "@/features/queueing/reorder/row";
import { useSessionStore } from "@/stores/session-store";
import { botSenderName, useBotsData } from "@/features/agent-session/bots/sender-name";
import { ICON_SIZE } from "@/styles/theme";
import {
  cancelQueuedMessage,
  editQueuedMessage,
  sendQueuedMessageNow,
  type RestoredQueuedMessage,
} from "./actions";
import { presentQueue, type QueueRowView } from "./view";

const ThemedArrowRightLeft = withUnistyles(ArrowRightLeft);
const ThemedArrowUp = withUnistyles(ArrowUp);
const ThemedBot = withUnistyles(Bot);
const ThemedClock = withUnistyles(Clock);
const ThemedGitPullRequest = withUnistyles(GitPullRequest);
const ThemedMonitor = withUnistyles(Monitor);
const ThemedPaperclip = withUnistyles(Paperclip);
const ThemedPause = withUnistyles(Pause);
const ThemedPencil = withUnistyles(Pencil);
const ThemedX = withUnistyles(X);

/** A few rows and the top of the next, so a longer queue reads as scrollable. */
const QUEUE_MAX_HEIGHT = 240;
/** Keep ~2 rows readable on phones without crowding the conversation or composer. */
const QUEUE_MAX_HEIGHT_COMPACT = 140;

interface ComposerQueueTrackProps {
  serverId: string;
  agentId: string;
  /** The user's send behavior setting. Send now interrupts only when it is `interrupt`; otherwise it steers. */
  sendBehavior: SendBehavior;
  providerLabel: (provider: string) => string;
  onMessageSent?: () => void;
  onRestore: (message: RestoredQueuedMessage) => void;
  onAlreadySending: () => void;
  onError: (error: unknown) => void;
}

/** The messages the host holds for this agent, in the order it will send them. */
export function ComposerQueueTrack({
  serverId,
  agentId,
  sendBehavior,
  providerLabel,
  onMessageSent,
  onRestore,
  onAlreadySending,
  onError,
}: ComposerQueueTrackProps): ReactElement | null {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const { model, queue } = useAgentQueue(serverId, agentId);
  const bots = useBotsData();
  const titles = useSessionStore(useShallow(selectSenderTitles(queue.items, serverId, bots)));
  const deliveredIds = useSessionStore((state) =>
    queue.items.length > 0
      ? state.sessions[serverId]?.observedDeliveredQueueIds.get(agentId)
      : undefined,
  );
  const view = useMemo(
    () =>
      presentQueue(queue, {
        t,
        agentTitle: (senderId) => titles[senderId] ?? null,
        providerLabel,
        deliveredIds,
      }),
    [deliveredIds, providerLabel, queue, t, titles],
  );

  const handleEdit = useCallback(
    (messageId: string) => {
      editQueuedMessage({
        model,
        messageId,
        localImages: useQueuedImages.getState().images.get(messageId),
        restore: (message) => {
          onRestore(message);
          rememberEditPlace(serverId, agentId, placeOfRow(queue.items, messageId));
        },
        alreadySending: onAlreadySending,
      }).catch(onError);
    },
    [agentId, model, onRestore, onAlreadySending, onError, serverId, queue.items],
  );
  const handleCancel = useCallback(
    (messageId: string) => {
      cancelQueuedMessage({ model, messageId, alreadySending: onAlreadySending }).catch(onError);
    },
    [model, onAlreadySending, onError],
  );
  const handleSendNow = useCallback(
    (messageId: string) => {
      const subscribeDelivered = (onDelivered: () => void) => {
        const before = useSessionStore
          .getState()
          .sessions[serverId]?.observedDeliveredQueueIds.get(agentId);
        return useSessionStore.subscribe((state) => {
          const current = state.sessions[serverId]?.observedDeliveredQueueIds.get(agentId);
          if (current && current !== before) {
            onDelivered();
          }
        });
      };
      sendQueuedMessageNow({
        model,
        messageId,
        sendBehavior,
        subscribeDelivered,
        onMessageSent,
      }).catch(onError);
    },
    [agentId, model, onError, onMessageSent, sendBehavior, serverId],
  );

  // The host refuses to change its queue without write access, so offer no control that would fail.
  const canControl = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("workspace.write") !== false,
  );
  // COMPAT(agentQueueReorder): added in Amble 0.2.6, remove gate after 2027-12-01.
  const canReorder = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.agentQueueReorder === true,
  );
  const handleMove = useCallback(
    async (messageId: string, beforeId: string | null) => {
      try {
        const result = await model.move(messageId, beforeId);
        if (result && !result.moved && result.reason === "already_dispatching") onAlreadySending();
        return result?.moved === true;
      } catch (error) {
        onError(error);
        return false;
      }
    },
    [model, onAlreadySending, onError],
  );
  const renderRow = useCallback(
    (row: QueueRowView, place: QueuePlace) => (
      <QueueRow
        key={row.id}
        serverId={serverId}
        agentId={agentId}
        row={row}
        // A row on its way to the agent stays put, and older hosts cannot move any.
        place={canControl && canReorder && row.movable ? place : null}
        canControl={canControl}
        onEdit={handleEdit}
        onCancel={handleCancel}
        onSendNow={handleSendNow}
      />
    ),
    [agentId, canControl, canReorder, handleCancel, handleEdit, handleSendNow, serverId],
  );

  const { runNowId } = view;
  const handleRunNow = useCallback(() => {
    if (runNowId) handleSendNow(runNowId);
  }, [handleSendNow, runNowId]);

  const failedToLoad = queue.status === "error";
  if (view.rows.length === 0 && !failedToLoad) return null;

  return (
    <View style={styles.track}>
      {failedToLoad ? (
        <View style={styles.status}>
          <Text style={styles.muted}>{t("composer.queue.loadFailed")}</Text>
          <Button variant="ghost" size="sm" onPress={model.retry}>
            {t("composer.queue.retry")}
          </Button>
        </View>
      ) : null}
      {view.notice ? (
        <View style={styles.status}>
          <LineIcon>
            {runNowId ? (
              <ThemedClock size={ICON_SIZE.xs} uniProps={mutedIconColorMapping} />
            ) : (
              <ThemedPause size={ICON_SIZE.xs} uniProps={mutedIconColorMapping} />
            )}
          </LineIcon>
          <Text style={styles.muted}>{view.notice}</Text>
          {runNowId && canControl ? (
            <Button variant="ghost" size="sm" onPress={handleRunNow} testID="agent-limit-run-now">
              {t("agentLimit.runNow")}
            </Button>
          ) : null}
        </View>
      ) : null}
      {/* The frame sizes the list: a style on this ScrollView is dropped on web. */}
      <View style={[styles.rowsFrame, isCompact && styles.rowsFrameCompact]}>
        <QueueScroll
          keyboardShouldPersistTaps="handled"
          nestedScrollEnabled
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.rows} role="list" aria-label={t("composer.queue.title")}>
            <QueueReorderList rows={view.rows} renderRow={renderRow} onMove={handleMove} nestable />
          </View>
        </QueueScroll>
      </View>
    </View>
  );
}

/** An icon beside text that truncates keeps its size; the text gives up the width. */
function LineIcon({ children }: { children: ReactNode }): ReactElement {
  return <View style={styles.lineIcon}>{children}</View>;
}

/** What to call each queued sender: its Bot's name, else its chat title. */
function selectSenderTitles(
  items: readonly PaseoAgentQueueItem[],
  hostId: string,
  bots: ReturnType<typeof useBotsData>,
) {
  return (state: ReturnType<typeof useSessionStore.getState>): Record<string, string> => {
    const titles: Record<string, string> = {};
    for (const { sender } of items) {
      if (sender.kind !== "agent_message" && sender.kind !== "agent_notification") continue;
      const host = sender.serverId ?? hostId;
      const session = state.sessions[host];
      const agent =
        session?.agents.get(sender.agentId) ?? session?.agentDetails.get(sender.agentId);
      const name =
        botSenderName(bots, {
          agentId: sender.agentId,
          serverId: host,
          labels: agent?.labels,
        }) ?? agent?.title;
      if (name) titles[sender.agentId] = name;
    }
    return titles;
  };
}

function QueueRow({
  serverId,
  agentId,
  row,
  place,
  canControl,
  onEdit,
  onCancel,
  onSendNow,
}: {
  serverId: string;
  agentId: string;
  row: QueueRowView;
  place: QueuePlace | null;
  canControl: boolean;
  onEdit: (messageId: string) => void;
  onCancel: (messageId: string) => void;
  onSendNow: (messageId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const iconSize = paneContentToolbarIconSize(isCompact);
  const handleEdit = useCallback(() => onEdit(row.id), [onEdit, row.id]);
  const handleCancel = useCallback(() => onCancel(row.id), [onCancel, row.id]);
  const handleSendNow = useCallback(() => onSendNow(row.id), [onSendNow, row.id]);

  return (
    <QueueCard place={place} style={styles.row}>
      <View style={styles.body}>
        {row.label ? (
          <View style={styles.meta}>
            <LineIcon>
              {row.icon === "device" ? (
                <ThemedMonitor size={ICON_SIZE.xs} uniProps={mutedIconColorMapping} />
              ) : row.icon === "change_request" ? (
                <ThemedGitPullRequest size={ICON_SIZE.xs} uniProps={mutedIconColorMapping} />
              ) : (
                <ThemedBot size={ICON_SIZE.xs} uniProps={mutedIconColorMapping} />
              )}
            </LineIcon>
            <Text style={styles.metaText} numberOfLines={1}>
              {row.label}
            </Text>
          </View>
        ) : null}
        {row.preview ? <QueueMessageText text={row.preview} /> : null}
        <QueuedImages serverId={serverId} agentId={agentId} messageId={row.id} />
        {row.attachmentLabel ? (
          <View style={styles.meta}>
            <LineIcon>
              <ThemedPaperclip size={ICON_SIZE.xs} uniProps={mutedIconColorMapping} />
            </LineIcon>
            <Text style={styles.metaText}>{row.attachmentLabel}</Text>
          </View>
        ) : null}
        {row.switchLabel ? (
          <View style={styles.meta}>
            <LineIcon>
              <ThemedArrowRightLeft size={ICON_SIZE.xs} uniProps={mutedIconColorMapping} />
            </LineIcon>
            <Text style={styles.metaText} numberOfLines={1}>
              {row.switchLabel}
            </Text>
          </View>
        ) : null}
        {row.steeringLabel ? (
          <View style={styles.meta}>
            <LineIcon>
              <ThemedClock size={ICON_SIZE.xs} uniProps={mutedIconColorMapping} />
            </LineIcon>
            <Text style={styles.metaText} numberOfLines={1}>
              {row.steeringLabel}
            </Text>
          </View>
        ) : null}
        {row.retryLabel ? (
          <View style={styles.meta}>
            <LineIcon>
              <ThemedClock size={ICON_SIZE.xs} uniProps={mutedIconColorMapping} />
            </LineIcon>
            <Text style={styles.metaText} numberOfLines={2}>
              {row.retryLabel}
            </Text>
          </View>
        ) : null}
      </View>
      {canControl ? (
        <View style={styles.actions}>
          {row.canEdit ? (
            <ToolbarButton
              label={t("composer.queue.edit")}
              tooltipSide="top"
              compact={isCompact}
              disabled={row.disabled}
              onPress={handleEdit}
            >
              <ThemedPencil size={iconSize} uniProps={mutedIconColorMapping} />
            </ToolbarButton>
          ) : null}
          {row.steeringLabel ? null : (
            <ToolbarButton
              label={t("composer.queue.sendNow")}
              tooltipSide="top"
              compact={isCompact}
              disabled={row.disabled}
              onPress={handleSendNow}
            >
              <ThemedArrowUp size={iconSize} uniProps={mutedIconColorMapping} />
            </ToolbarButton>
          )}
          <ToolbarButton
            label={t("composer.queue.cancel")}
            tooltipSide="top"
            compact={isCompact}
            disabled={row.disabled}
            onPress={handleCancel}
          >
            <ThemedX size={iconSize} uniProps={mutedIconColorMapping} />
          </ToolbarButton>
        </View>
      ) : null}
    </QueueCard>
  );
}

const styles = StyleSheet.create((theme) => ({
  // The composer's height is capped. When it runs out, the queue gives up height and its rows
  // scroll before the message input shrinks.
  track: {
    flexShrink: 1000,
    minHeight: 0,
    gap: theme.spacing[2],
  },
  // Rows put their text on the composer's text rail: the same border, then the same padding.
  // The status line carries a clear border to land there too.
  status: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: COMPOSER_PADDING_HORIZONTAL,
    borderLeftWidth: theme.borderWidth[1],
    borderColor: "transparent",
  },
  muted: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  rowsFrame: {
    flexShrink: 1,
    minHeight: 0,
    maxHeight: QUEUE_MAX_HEIGHT,
  },
  rowsFrameCompact: {
    maxHeight: QUEUE_MAX_HEIGHT_COMPACT,
  },
  rows: {
    gap: theme.spacing[2],
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingLeft: COMPOSER_PADDING_HORIZONTAL,
    paddingRight: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    backgroundColor: theme.colors.surface1,
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  body: {
    flex: 1,
    minWidth: 0,
    gap: theme.spacing[1],
  },
  meta: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
  },
  lineIcon: {
    flexShrink: 0,
  },
  metaText: {
    flexShrink: 1,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
  },
}));
