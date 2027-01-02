// Adapted from AppState+NeedsYouWidget.swift in Hermes Conduit (MIT, Copyright (c) 2026 Hermes
// Conduit, github.com/kaishi00/hermes-conduit). Modified by Amble: writes into the App Group the
// widget extension already shares and asks WidgetKit to reload the Needs you timeline.
import Constants from "expo-constants";
import { Directory, File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import bridge from "../../../../modules/amble-usage-widget/src/AmbleUsageWidgetModule";
import {
  NEEDS_YOU_WIDGET_FILE,
  shouldReplaceNeedsYouSnapshot,
  type NeedsYouWidgetSnapshot,
} from "./snapshot";

let lastWritten: NeedsYouWidgetSnapshot | null = null;

/** The App Group shared with the widget extension; null when this build has no entitlement. */
function sharedRoot(): Directory | null {
  if (Platform.OS !== "ios") return null;
  const bundleIdentifier = Constants.expoConfig?.ios?.bundleIdentifier;
  return bundleIdentifier
    ? (Paths.appleSharedContainers[`group.${bundleIdentifier}`] ?? null)
    : null;
}

export function isNeedsYouWidgetAvailable(): boolean {
  return sharedRoot() !== null;
}

export async function writeNeedsYouWidgetSnapshot(snapshot: NeedsYouWidgetSnapshot): Promise<void> {
  const root = sharedRoot();
  if (!root || !shouldReplaceNeedsYouSnapshot(lastWritten, snapshot)) return;
  try {
    const file = new File(root, NEEDS_YOU_WIDGET_FILE);
    file.create({ overwrite: true, intermediates: true });
    file.write(JSON.stringify(snapshot));
    lastWritten = snapshot;
    await bridge?.reloadNeedsYou?.();
  } catch {
    console.warn("[needs-you-widget] Could not write the counts");
  }
}

export async function clearNeedsYouWidgetSnapshot(): Promise<void> {
  const root = sharedRoot();
  if (!root) return;
  try {
    const file = new File(root, NEEDS_YOU_WIDGET_FILE);
    lastWritten = null;
    if (!file.exists) return;
    file.delete();
    await bridge?.reloadNeedsYou?.();
  } catch {
    console.warn("[needs-you-widget] Could not clear the counts");
  }
}
