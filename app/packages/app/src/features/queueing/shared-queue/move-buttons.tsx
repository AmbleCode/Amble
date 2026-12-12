import { useCallback, useEffect, useRef } from "react";
import { View } from "react-native";
import { ChevronDown, ChevronUp } from "lucide-react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { ICON_SIZE, type Theme } from "@/styles/theme";

const ThemedChevronUp = withUnistyles(ChevronUp);
const ThemedChevronDown = withUnistyles(ChevronDown);
const foreground = (theme: Theme) => ({ color: theme.colors.foreground });
const muted = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

export interface QueueMoveFocus {
  id: string;
  offset: -1 | 1;
}

/**
 * The keyboard and pointer path for reordering one queued message. A move re-inserts the row,
 * which drops focus, so the row that moved takes it back: on the same button, or on the other
 * one when the message reached an end.
 */
export function QueueMoveButtons({
  id,
  position,
  count,
  focus,
  onMove,
  onFocused,
}: {
  id: string;
  position: number;
  count: number;
  focus: QueueMoveFocus | null;
  onMove(id: string, offset: -1 | 1): void;
  onFocused(): void;
}) {
  const up = useRef<View>(null);
  const down = useRef<View>(null);
  const first = position === 0;
  const last = position === count - 1;
  const moveUp = useCallback(() => onMove(id, -1), [id, onMove]);
  const moveDown = useCallback(() => onMove(id, 1), [id, onMove]);
  useEffect(() => {
    if (focus?.id !== id) return;
    const goUp = focus.offset === -1 ? !first : last;
    (goUp ? up : down).current?.focus?.();
    onFocused();
  }, [first, focus, id, last, onFocused]);
  const place = `queued message ${position + 1} of ${count}`;
  return (
    <View style={styles.buttons}>
      <Pressable
        ref={up}
        onPress={moveUp}
        disabled={first}
        style={styles.button}
        accessibilityRole="button"
        accessibilityLabel={`Move ${place} up`}
      >
        <ThemedChevronUp size={ICON_SIZE.sm} uniProps={first ? muted : foreground} />
      </Pressable>
      <Pressable
        ref={down}
        onPress={moveDown}
        disabled={last}
        style={styles.button}
        accessibilityRole="button"
        accessibilityLabel={`Move ${place} down`}
      >
        <ThemedChevronDown size={ICON_SIZE.sm} uniProps={last ? muted : foreground} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  buttons: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  button: {
    width: 32,
    height: 32,
    borderRadius: theme.borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface2,
  },
}));
