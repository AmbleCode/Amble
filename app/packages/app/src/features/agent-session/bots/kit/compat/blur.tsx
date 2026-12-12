// Blurred surfaces. Amble draws no blur: a blur view is the menu surface color, solid.
import type { ViewProps } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { botsColor } from "../tokens";
import { View } from "./react-native";

export function BlurView({
  intensity: _intensity,
  tint: _tint,
  style,
  ...props
}: ViewProps & { className?: string; intensity?: number; tint?: string }) {
  return <View {...props} style={[styles.surface, style]} />;
}

const styles = StyleSheet.create((theme) => ({
  surface: { backgroundColor: botsColor(theme, "popover") },
}));
