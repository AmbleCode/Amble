import type { NativeWatchModule, WatchBridge } from "./bridge";

/** No WatchConnectivity outside an iOS build; the settings section stays hidden. */
export function watchCompanionModule(): NativeWatchModule | null {
  return null;
}

export function createWatchBridge(): WatchBridge | null {
  return null;
}
