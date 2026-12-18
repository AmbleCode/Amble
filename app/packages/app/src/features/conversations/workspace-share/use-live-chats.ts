import { useSyncExternalStore } from "react";
import { liveChats } from "./guest-ports";

export function useLiveChats() {
  return useSyncExternalStore(liveChats.subscribe, liveChats.snapshot, liveChats.snapshot);
}
