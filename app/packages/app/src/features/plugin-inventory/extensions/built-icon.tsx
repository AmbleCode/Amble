import React from "react";
import { Image } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { builtExtensionIconSource } from "./built-icon-art";
import type { BuiltExtension } from "./built-catalog";

/** Packages without product artwork fall back to the monogram mark. */
export function hasBuiltExtensionIcon(id: string): boolean {
  return builtExtensionIconSource(id) !== undefined;
}

export function BuiltExtensionIcon({ entry }: { entry: BuiltExtension }) {
  return (
    <Image
      source={builtExtensionIconSource(entry.id)}
      style={styles.icon}
      resizeMode="contain"
      testID={`extension-icon-${entry.id}`}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  icon: {
    width: theme.spacing[8],
    height: theme.spacing[8],
    borderRadius: theme.borderRadius.lg,
  },
}));
