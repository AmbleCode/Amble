import { useCallback, useMemo } from "react";
import { View } from "react-native";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import Pause from "lucide-react-native/icons/pause";
import Play from "lucide-react-native/icons/play";
import Trash2 from "lucide-react-native/icons/trash";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import type { GoalAction } from "./observation";
import type { GoalActionState } from "./actions";

export function GoalControls({
  actions,
  compact,
  canAct,
  actionState,
  expanded,
  onToggleDetails,
  onAction,
}: {
  actions: GoalAction[];
  compact: boolean;
  canAct: boolean;
  actionState: GoalActionState;
  expanded: boolean;
  onToggleDetails: () => void;
  onAction: (action: GoalAction) => void;
}) {
  const size = compact ? "md" : "sm";
  const primary = actions.find((action) => action !== "clear");
  const disabled = !canAct || actionState.pending !== null;
  const primaryAction = useCallback(() => {
    if (primary) onAction(primary);
  }, [primary, onAction]);
  const accessibilityState = useMemo(() => ({ expanded }), [expanded]);
  const clear = useCallback(() => onAction("clear"), [onAction]);
  return (
    <View style={styles.controls}>
      {primary ? (
        <Button
          variant="default"
          size={size}
          leftIcon={primary === "pause" ? Pause : Play}
          accessibilityLabel={primary === "pause" ? "Pause goal" : "Resume goal"}
          disabled={disabled}
          loading={actionState.pending === primary}
          onPress={primaryAction}
        >
          {primary === "pause" ? "Pause" : "Resume"}
        </Button>
      ) : null}
      {actions.includes("clear") ? (
        <Button
          variant="outline"
          size={size}
          accessibilityLabel="Clear goal"
          leftIcon={Trash2}
          disabled={disabled}
          loading={actionState.pending === "clear"}
          onPress={clear}
        >
          Clear
        </Button>
      ) : null}
      <Button
        variant="ghost"
        size={size}
        leftIcon={expanded ? ChevronUp : ChevronDown}
        accessibilityLabel={expanded ? "Hide goal details" : "Show goal details"}
        accessibilityState={accessibilityState}
        onPress={onToggleDetails}
      >
        Details
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  controls: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[1],
    maxWidth: "100%",
  },
}));
