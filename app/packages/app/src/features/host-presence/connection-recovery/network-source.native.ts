import { NativeModules, TurboModuleRegistry } from "react-native";
import type { NetworkReport } from "./network-source";

export type { NetworkReport } from "./network-source";

/**
 * Network changes from @react-native-community/netinfo (MIT). An installed app built
 * before the module was added gets no events and keeps the foreground and backoff retries.
 */
export function watchNetwork(listener: (report: NetworkReport) => void): () => void {
  // Requiring the library without its native half throws, so look for that first.
  if (!TurboModuleRegistry.get("RNCNetInfo") && !NativeModules.RNCNetInfo) return () => {};
  const NetInfo = (
    require("@react-native-community/netinfo") as typeof import("@react-native-community/netinfo")
  ).default;
  return NetInfo.addEventListener((state) => {
    const address = (state.details as { ipAddress?: string } | null)?.ipAddress ?? "";
    listener({ connected: state.isConnected !== false, key: `${state.type}|${address}` });
  });
}
