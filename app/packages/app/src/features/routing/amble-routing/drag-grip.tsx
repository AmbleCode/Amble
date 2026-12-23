import { View } from "react-native";
import GripVertical from "lucide-react-native/icons/grip-vertical";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { DraggableListDragHandleProps } from "@/components/draggable-list.types";
import { ICON_SIZE, type Theme } from "@/styles/theme";

const ThemedGrip = withUnistyles(GripVertical);
const mutedColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

/** The web drag activator for one row; keyboard and touch reorder through the row buttons. */
export function DragGrip({
  dragHandleProps,
  label,
  index,
}: {
  dragHandleProps: DraggableListDragHandleProps;
  label: string;
  index: number;
}) {
  if (!dragHandleProps.listeners) return null;
  return (
    <View
      ref={dragHandleProps.setActivatorNodeRef as never}
      style={styles.grip}
      {...dragHandleProps.attributes}
      {...dragHandleProps.listeners}
      accessibilityLabel={label}
      testID={`amble-routing-grip-${index}`}
    >
      <ThemedGrip size={ICON_SIZE.sm} uniProps={mutedColor} pointerEvents="none" />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  grip: {
    width: theme.iconSize.md,
    height: theme.iconSize.md,
    alignItems: "center",
    justifyContent: "center",
  },
}));
