import type { ReactNode } from "react";
import { Text } from "../react-native";
import { StyleSheet } from "react-native-unistyles";
import { botsColor } from "../../tokens";
import { classStyleOf } from "../class-style";

/** A field's hint under it, small and quiet. */
export function Description({ children, className }: { children: ReactNode; className?: string }) {
  return <Text style={[styles.hint, classStyleOf(className)]}>{children}</Text>;
}

const styles = StyleSheet.create((theme) => ({
  hint: {
    color: botsColor(theme, "muted-foreground"),
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
}));
