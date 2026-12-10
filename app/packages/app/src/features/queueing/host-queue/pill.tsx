import { useCallback, useMemo, type ReactElement } from "react";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { PressHighlight } from "@/components/ui/press-highlight";
import { composerPillStyles } from "@/composer/pill-styles";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  queueDisclosureScope,
  toggleQueueClosed,
  useHostQueueToggle,
  useQueueDisclosure,
} from "./disclosure-state";

const expandedState = { expanded: true };
const closedState = { expanded: false };

/** The queue's open/close toggle for the pill row, or nothing while no message waits. */
export function useQueuePill(serverId: string, agentId: string): ReactElement | null {
  const scope = queueDisclosureScope(serverId, agentId);
  useHostQueueToggle(scope);
  const { count } = useQueueDisclosure(scope);
  return useMemo(() => (count > 0 ? <QueuePill scope={scope} /> : null), [count, scope]);
}

function QueuePill({ scope }: { scope: string }): ReactElement {
  const { t } = useTranslation();
  const { closed, count } = useQueueDisclosure(scope);
  // On phones the pill is only the count, so it stops crowding the background-work pill.
  const isCompact = useIsCompactFormFactor();
  const handlePress = useCallback(() => toggleQueueClosed(scope), [scope]);
  const pillStyle = useCallback(
    ({ hovered }: { pressed: boolean; hovered?: boolean }) => [
      composerPillStyles.body,
      hovered && composerPillStyles.bodyActive,
    ],
    [],
  );
  const labelStyle = useMemo(
    () => [composerPillStyles.label, !closed && composerPillStyles.labelActive],
    [closed],
  );
  let label = t("heldQueue.close");
  if (isCompact) label = String(count);
  else if (closed) label = t("heldQueue.toggle", { count });
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={closed ? t("heldQueue.openLabel", { count }) : t("heldQueue.close")}
      accessibilityState={closed ? closedState : expandedState}
      testID="pending-queue-toggle"
      onPress={handlePress}
      style={pillStyle}
      highlightStyle={composerPillStyles.bodyActive}
    >
      <Text style={labelStyle} numberOfLines={1}>
        {label}
      </Text>
    </PressHighlight>
  );
}
