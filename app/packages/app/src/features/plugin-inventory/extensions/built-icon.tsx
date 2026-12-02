import React from "react";
import { Image } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import terminal from "./assets/terminal-appearance.png";
import githubPanel from "./assets/github-panel.png";
import marimo from "./assets/research-marimo.png";
import teams from "./assets/amble-teams.png";
import video from "./assets/video-editor.png";
import design from "./assets/amble-design.png";
import notebooks from "./assets/amble-notebooks.png";
import craftAnything from "./assets/craft-anything.png";
import vscodium from "./assets/vscodium.png";
import type { BuiltExtension } from "./built-catalog";

const icons: Record<string, number> = {
  "amble-teams": teams,
  "terminal-appearance": terminal,
  "github-panel": githubPanel,
  "research-marimo": marimo,
  "video-editor": video,
  "amble-design": design,
  "amble-notebooks": notebooks,
  "craft-anything": craftAnything,
  "vscodium-ide": vscodium,
};

/** Packages without product artwork fall back to the monogram mark. */
export function hasBuiltExtensionIcon(id: string): boolean {
  return Object.hasOwn(icons, id);
}

export function BuiltExtensionIcon({ entry }: { entry: BuiltExtension }) {
  return (
    <Image
      source={icons[entry.id]}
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
