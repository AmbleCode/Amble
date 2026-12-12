import { useCallback, useMemo, type ReactElement } from "react";
import { Text } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  queueToggleLabel,
  toggleQueueClosed,
  useQueueDisclosure,
} from "@/features/queueing/shared-queue";
import { composerPillStyles } from "./pill-styles";

const expandedState = { expanded: true };
const closedState = { expanded: false };

/** The queue's open/close toggle, shown at the right end of the pill row. */
export function ComposerQueuePill({ scope }: { scope: string }): ReactElement {
  const { closed, count } = useQueueDisclosure(scope);
  // On phones the pill is only the count, so it stops crowding the background-work pill.
  const isCompact = useIsCompactFormFactor();
  const handlePress = useCallback(() => toggleQueueClosed(scope), [scope]);
  const pillStyle = useCallback(
    ({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
      composerPillStyles.body,
      (pressed || hovered) && composerPillStyles.bodyActive,
    ],
    [],
  );
  const labelStyle = useMemo(
    () => [composerPillStyles.label, !closed && composerPillStyles.labelActive],
    [closed],
  );
  let label = "Close queue";
  if (isCompact) label = String(count);
  else if (closed) label = `Queue (${count})`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={queueToggleLabel(closed, count)}
      accessibilityState={closed ? closedState : expandedState}
      testID="pending-queue-toggle"
      onPress={handlePress}
      style={pillStyle}
    >
      <Text style={labelStyle} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}
