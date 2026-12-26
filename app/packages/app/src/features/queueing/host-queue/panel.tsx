import { useCallback, useMemo, type ReactElement, type ReactNode } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { useAgentQueue } from "@/agent-queue";
import { Button } from "@/components/ui/button";
import type { RestoredQueuedMessage } from "@/composer/queue/actions";
import { visibleQueueItems } from "@/composer/queue/view";
import { COMPOSER_PADDING_HORIZONTAL } from "@/composer/input/toolbar-rails";
import { useIsCompactFormFactor } from "@/constants/layout";
import { HostBadge } from "@/hosts/host-badge";
import { useHostBadges } from "@/hosts/use-host-badges";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import {
  queueDisclosureScope,
  toggleQueueClosed,
  usePublishQueueCount,
  useQueueDisclosure,
} from "./disclosure-state";
import { useHeld } from "./hold";
import { useLegacyQueue } from "./legacy-store";
import { LegacyQueueTrack } from "./legacy-track";

const expandedState = { expanded: true };
const closedState = { expanded: false };

/** Everything waiting for this chat, behind one open/close control. */
export function QueuePanel({
  serverId,
  agentId,
  onRestore,
  onError,
  children,
}: {
  serverId: string;
  agentId: string;
  onRestore: (message: RestoredQueuedMessage) => void;
  onError: (error: unknown) => void;
  children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const scope = queueDisclosureScope(serverId, agentId);
  const { queue } = useAgentQueue(serverId, agentId);
  const held = useHeld({ serverId, agentId });
  const client = useHostRuntimeClient(serverId);
  const older = useLegacyQueue(client, serverId, agentId);
  const deliveredIds = useSessionStore((state) =>
    queue.items.length > 0
      ? state.sessions[serverId]?.observedDeliveredQueueIds.get(agentId)
      : undefined,
  );
  // Count what the rows show: a message already in the transcript must not keep this panel's
  // toggle and label on screen for the frames before the host drops it.
  const count = visibleQueueItems(queue.items, deliveredIds).length + held.length + older.length;
  usePublishQueueCount(scope, count);
  const { closed, hosted } = useQueueDisclosure(scope);
  // Name the computer that owns this queue, even when it is this one, so a queue seen from
  // another device says where its messages are waiting.
  const hostBadge = useHostBadges({ enabled: true, labelThisComputer: true }).get(serverId) ?? null;
  const handleToggle = useCallback(() => toggleQueueClosed(scope), [scope]);
  // An empty view still takes the composer's gap, which would shorten the transcript by it.
  const empty = count === 0 && queue.status !== "error";
  const contentStyle = useMemo(
    () => [styles.content, (closed || empty) && styles.hidden],
    [closed, empty],
  );
  const label = closed ? t("heldQueue.toggle", { count }) : t("heldQueue.close");
  return (
    <>
      {!hosted && count > 0 ? (
        <View style={styles.controls}>
          <Button
            variant="ghost"
            size={compact ? "md" : "sm"}
            onPress={handleToggle}
            accessibilityLabel={closed ? t("heldQueue.openLabel", { count }) : label}
            accessibilityState={closed ? closedState : expandedState}
            testID="pending-queue-toggle"
          >
            {label}
          </Button>
        </View>
      ) : null}
      <View style={contentStyle}>
        {count > 0 && hostBadge ? (
          <View style={styles.hostHeader} testID="queue-host-header">
            <HostBadge badge={hostBadge} />
          </View>
        ) : null}
        {children}
        <LegacyQueueTrack
          serverId={serverId}
          client={client}
          entries={older}
          onRestore={onRestore}
          onError={onError}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  controls: { alignItems: "flex-start" },
  // Web views do not shrink unless told to. Without this the queue keeps its full height and
  // pushes the message input out of a short composer.
  content: { flexShrink: 1000, minHeight: 0, gap: theme.spacing[2] },
  // Sit on the composer's text rail, with a faint rule separating the label from the rows.
  hostHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: COMPOSER_PADDING_HORIZONTAL,
    paddingBottom: theme.spacing[1],
    borderBottomWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  hidden: { display: "none" },
}));
