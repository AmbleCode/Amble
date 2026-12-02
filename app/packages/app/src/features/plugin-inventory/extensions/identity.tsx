import React, { type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { ExtensionPlatform } from "./registry";

export const PLATFORM_LABELS: Record<ExtensionPlatform | "all", string> = {
  all: "All platforms",
  windows: "Windows",
  macos: "macOS",
  linux: "Linux",
  ios: "iOS",
  android: "Android",
};

/**
 * Decorative identity tile. Community listings carry no icon field and Amble never
 * downloads third-party assets, so a listing shows the first character of its own
 * name; curated entries pass a product icon as children. The adjacent title names
 * the entry.
 */
export function ExtensionMark({
  name,
  size = "md",
  children,
}: {
  name: string;
  size?: "md" | "lg";
  children?: ReactNode;
}) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.mark, size === "lg" && styles.markLg]}
    >
      {children ?? (
        <Text style={[styles.monogram, size === "lg" && styles.monogramLg]}>
          {Array.from(name)[0]?.toLocaleUpperCase()}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  mark: {
    width: theme.spacing[8],
    height: theme.spacing[8],
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
  },
  markLg: {
    width: theme.spacing[12],
    height: theme.spacing[12],
    borderRadius: theme.borderRadius.xl,
  },
  monogram: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  monogramLg: { fontSize: theme.fontSize.xl },
}));
