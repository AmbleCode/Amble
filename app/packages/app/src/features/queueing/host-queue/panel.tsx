import { useCallback, useMemo, type ReactElement, type ReactNode } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { useAgentQueue } from "@/agent-queue";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  queueDisclosureScope,
  toggleQueueClosed,
  usePublishQueueCount,
  useQueueDisclosure,
} from "./disclosure-state";
import { useHeld } from "./hold";

const expandedState = { expanded: true };
const closedState = { expanded: false };

/** Everything waiting for this chat, behind one open/close control. */
export function QueuePanel({
  serverId,
  agentId,
  children,
}: {
  serverId: string;
  agentId: string;
  children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const scope = queueDisclosureScope(serverId, agentId);
  const { queue } = useAgentQueue(serverId, agentId);
  const held = useHeld({ serverId, agentId });
  const count = queue.items.length + held.length;
  usePublishQueueCount(scope, count);
  const { closed, hosted } = useQueueDisclosure(scope);
  const handleToggle = useCallback(() => toggleQueueClosed(scope), [scope]);
  const contentStyle = useMemo(() => [styles.content, closed && styles.hidden], [closed]);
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
      <View style={contentStyle}>{children}</View>
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  controls: { alignItems: "flex-start" },
  content: { gap: theme.spacing[2] },
  hidden: { display: "none" },
}));
