import { forwardRef, useCallback, type ReactNode } from "react";
import type { PressableStateCallbackType, StyleProp, View, ViewStyle } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { PressHighlight } from "@/components/ui/press-highlight";
import type { PressHighlightProps } from "@/components/ui/press-highlight.types";
import { pressedByPerson } from "../../seams/person";
import { botsColor } from "../tokens";

type PressState = PressableStateCallbackType & { hovered?: boolean; focused?: boolean };

/**
 * The kit's one pressable surface (`DESIGN.md` §3): hover and press fill with `fill-hover`, focus
 * draws the `ring`, disabled dims to half. Every pressable kit row and tile is one of these, and
 * each press is noted as the person's own.
 */
export const PressRow = forwardRef<
  View,
  Omit<PressHighlightProps, "style" | "children"> & {
    style?: StyleProp<ViewStyle>;
    children: ReactNode;
  }
>(function PressRow({ style, disabled, children, onPress, ...props }, ref) {
  const stateStyle = useCallback(
    (state: PressableStateCallbackType) => {
      const { hovered, focused } = state as PressState;
      return [
        style,
        hovered && !disabled ? styles.fill : null,
        focused && !disabled ? styles.focused : null,
        disabled ? styles.disabled : null,
      ];
    },
    [style, disabled],
  );
  return (
    <PressHighlight
      ref={ref}
      {...props}
      onPress={pressedByPerson(onPress ?? undefined)}
      disabled={disabled}
      highlightStyle={styles.fill}
      style={stateStyle}
    >
      {children}
    </PressHighlight>
  );
});

const styles = StyleSheet.create((theme) => ({
  fill: { backgroundColor: botsColor(theme, "fill-hover") },
  focused: {
    outlineColor: botsColor(theme, "ring"),
    outlineStyle: "solid",
    outlineWidth: 2,
    outlineOffset: -2,
  },
  disabled: { opacity: theme.opacity[50] },
}));
