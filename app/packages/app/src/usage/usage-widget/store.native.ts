// Adapted from AppState+UsageWidget.swift in Hermes Conduit (MIT, Copyright (c) 2026 kaishi00,
// github.com/kaishi00/hermes-conduit). Modified by Amble: writes the snapshot the app already has
// into the shared App Group container and asks WidgetKit to reload the Plan limits timeline.
import { Directory, File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import bridge from "../../../modules/amble-usage-widget/src/AmbleUsageWidgetModule";
import { USAGE_WIDGET_FILE, type UsageWidgetSnapshot } from "./snapshot";

let lastWritten: string | null = null;

/** The App Group shared with the widget extension; null when this build has no entitlement. */
function sharedRoot(): Directory | null {
  if (Platform.OS !== "ios") return null;
  const containers = Paths.appleSharedContainers ?? {};
  const group = Object.keys(containers).find(
    (id) =>
      id.startsWith("group.") &&
      !id.endsWith(".watchkitapp") &&
      !id.endsWith(".notifications"),
  );
  return group ? containers[group] : null;
}

export async function writeUsageWidgetSnapshot(snapshot: UsageWidgetSnapshot): Promise<boolean> {
  const root = sharedRoot();
  if (!root) return false;
  const json = JSON.stringify(snapshot);
  if (json === lastWritten) return false;
  try {
    const file = new File(root, USAGE_WIDGET_FILE);
    file.create({ overwrite: true, intermediates: true });
    file.write(json);
    lastWritten = json;
    await bridge?.reload();
    return true;
  } catch (error) {
    console.warn("[usage-widget] Could not write the Plan limits snapshot", error);
    return false;
  }
}
