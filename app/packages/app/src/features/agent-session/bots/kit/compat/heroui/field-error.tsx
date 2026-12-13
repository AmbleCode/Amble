import type { ReactNode } from "react";
import { Text } from "../react-native";
import { StyleSheet } from "react-native-unistyles";
import { botsColor } from "../../tokens";
import { classStyleOf } from "../class-style";
import { useFieldState } from "./field-context";

/** What is wrong with a field's value. Shown only while its field is invalid. */
export function FieldError({ children, className }: { children: ReactNode; className?: string }) {
  const { isInvalid } = useFieldState();
  if (!isInvalid) return null;
  return (
    <Text accessibilityRole="alert" style={[styles.error, classStyleOf(className)]}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create((theme) => ({
  error: {
    color: botsColor(theme, "destructive"),
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
}));
