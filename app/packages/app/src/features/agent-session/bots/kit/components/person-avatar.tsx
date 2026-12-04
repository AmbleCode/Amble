import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { botsColor } from "../tokens";
import { Text } from "./text";

/** Up to two initials from a name or an address. */
export function initialsOf(name: string): string {
  return name
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

/** A person, as their initials in a quiet circle. */
export function PersonAvatar({ name, size = 36 }: { name: string; size?: number }) {
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={name}
      style={[styles.circle, { width: size, height: size }]}
    >
      <Text variant={size >= 48 ? "heading" : "caption"} accessibilityRole="none">
        {initialsOf(name) || "?"}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  circle: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.full,
    borderWidth: theme.borderWidth[1],
    borderColor: botsColor(theme, "border"),
    backgroundColor: botsColor(theme, "muted"),
  },
}));
