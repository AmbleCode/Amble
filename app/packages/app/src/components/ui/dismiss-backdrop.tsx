// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback } from "react";
import { Pressable, StyleSheet, type GestureResponderEvent } from "react-native";

/** The invisible layer behind a dialog that closes it when pressed outside the dialog. */
export function DismissBackdrop({ label, onPress }: { label: string; onPress: () => void }) {
  const handlePress = useCallback(
    (event: GestureResponderEvent) => {
      // On web the second click of a double-click that opened the dialog lands here.
      if (((event?.nativeEvent as { detail?: number } | undefined)?.detail ?? 0) > 1) return;
      onPress();
    },
    [onPress],
  );
  return (
    <Pressable accessibilityLabel={label} style={StyleSheet.absoluteFill} onPress={handlePress} />
  );
}
