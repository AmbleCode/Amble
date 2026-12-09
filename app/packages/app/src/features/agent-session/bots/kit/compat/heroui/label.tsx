import type { ReactNode } from "react";
import { Text } from "../react-native";
import { StyleSheet } from "react-native-unistyles";
import { botsColor } from "../../tokens";
import { classStyleOf } from "../class-style";

/** A field's label, as the app's form fields draw theirs. */
export function Label({ children, className }: { children: ReactNode; className?: string }) {
  return <Text style={[styles.label, classStyleOf(className)]}>{children}</Text>;
}

const styles = StyleSheet.create((theme) => ({
  label: {
    color: botsColor(theme, "muted-foreground"),
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
  },
}));
